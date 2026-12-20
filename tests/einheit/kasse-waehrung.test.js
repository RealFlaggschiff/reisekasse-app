// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { KassenFehler, kasseLaden } from '../../app/js/kasse.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

async function kasseMitReise() {
  const db = speicherImArbeitsspeicher();
  const kasse = await kasseLaden(db, testUmgebung());
  const reise = await kasse.reiseAnlegen({ name: 'Bangkok', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }] });
  const [anna, ben] = reise.personenIds;
  assert.ok(anna && ben);
  /** @param {Partial<import('../../app/js/kasse.js').Entwurf>} felder */
  const entwurf = (felder) => ({
    reiseId: reise.id, art: /** @type {const} */ ('ausgabe'), datum: '2026-12-19', beschreibung: 'Tuk-Tuk', betrag: 120000, bezahltVon: anna, fuerPersonen: [anna, ben], ...felder,
  });
  return { db, kasse, reise, anna, ben, entwurf };
}

/** @param {RegExp} meldung */
const kassenFehler = (meldung) => (/** @type {unknown} */ f) => f instanceof KassenFehler && meldung.test(f.message);

describe('Ausgaben in Fremdwährung', () => {
  test('Betrag, Währung und Kurs bleiben, der Basisbetrag wird umgerechnet', async () => {
    const { kasse, reise, entwurf } = await kasseMitReise();
    const b = await kasse.buchungSpeichern(entwurf({ waehrung: 'THB', kurs: '36.608' }));
    assert.equal(b.betrag, 120000);
    assert.equal(b.waehrung, 'THB');
    assert.equal(b.kurs, '36.608');
    assert.equal(b.betragBasis, 3278);
    assert.equal(kasse.abrechnung(reise.id).summe, 3278);
  });

  test('ohne Währung gilt die Basiswährung mit Kurs 1', async () => {
    const { kasse, entwurf } = await kasseMitReise();
    const b = await kasse.buchungSpeichern(entwurf({ betrag: 500 }));
    assert.deepEqual([b.waehrung, b.kurs, b.betragBasis], ['EUR', '1', 500]);
  });

  test('in der Basiswährung ist der Kurs immer 1, auch wenn ein anderer mitkommt', async () => {
    const { kasse, entwurf } = await kasseMitReise();
    const b = await kasse.buchungSpeichern(entwurf({ betrag: 500, waehrung: 'EUR', kurs: '2' }));
    assert.deepEqual([b.kurs, b.betragBasis], ['1', 500]);
  });

  test('beim Bearbeiten wird mit dem neuen Betrag und Kurs neu umgerechnet', async () => {
    const { kasse, entwurf } = await kasseMitReise();
    const alt = await kasse.buchungSpeichern(entwurf({ waehrung: 'THB', kurs: '36.608' }));
    const neu = await kasse.buchungSpeichern(entwurf({ betrag: 60000, waehrung: 'THB', kurs: '30' }), alt.id);
    assert.equal(neu.betragBasis, 2000);
  });

  const falsch = [
    [{ waehrung: 'THB' }, /Kurs fehlt/],
    [{ waehrung: 'THB', kurs: '' }, /Kurs fehlt/],
    [{ waehrung: 'THB', kurs: '0' }, /größer als 0/],
    [{ waehrung: 'THB', kurs: '36,6' }, /Kurs/],
    [{ waehrung: 'XYZ', kurs: '1' }, /unbekannt/],
    [{ waehrung: 'thb', kurs: '36.6' }, /unbekannt/],
    [{ waehrung: 'VND', kurs: '27000', betrag: 100 }, /weniger als/],
    [{ waehrung: 'USD', kurs: '0.0001', betrag: 99999999999999 }, /zu groß/],
  ];
  for (const [felder, meldung] of falsch) {
    test(`abgelehnt: ${JSON.stringify(felder)}`, async () => {
      const { db, kasse, entwurf } = await kasseMitReise();
      await assert.rejects(kasse.buchungSpeichern(entwurf(/** @type {object} */ (felder))), kassenFehler(/** @type {RegExp} */ (meldung)));
      assert.equal(db.daten.buchungen.size, 0);
    });
  }
});

describe('zuletzt genutzte Währung', () => {
  test('wird je Reise vorbelegt, sonst die Basiswährung', async () => {
    const { db, kasse, reise, entwurf } = await kasseMitReise();
    const jetzt = new Date(2026, 11, 20, 12, 0);
    assert.equal(kasse.vorbelegung(reise.id, jetzt).waehrung, 'EUR');
    await kasse.buchungSpeichern(entwurf({ waehrung: 'THB', kurs: '36.608' }));
    assert.equal(kasse.vorbelegung(reise.id, jetzt).waehrung, 'THB');
    assert.equal((await kasseLaden(db, testUmgebung())).vorbelegung(reise.id, jetzt).waehrung, 'THB', 'bleibt nach Neustart');
  });

  test('eine Zahlung ändert sie nicht', async () => {
    const { kasse, reise, anna, ben, entwurf } = await kasseMitReise();
    await kasse.buchungSpeichern(entwurf({ art: 'zahlung', waehrung: 'THB', kurs: '36.608', bezahltVon: ben, fuerPersonen: [anna] }));
    assert.equal(kasse.vorbelegung(reise.id, new Date(2026, 11, 20)).waehrung, 'EUR');
  });

  test('Einstellungen aus Stufe 2 ohne dieses Feld werden weiter genutzt', async () => {
    const db = speicherImArbeitsspeicher();
    await db.schreibe('einstellungen', { schluessel: 'geraet', geraetId: 'altes-geraet', aktiveReiseId: null, ichBin: {}, zuletztZahler: {} });
    const kasse = await kasseLaden(db, testUmgebung());
    assert.equal(kasse.einstellungen.geraetId, 'altes-geraet');
    assert.deepEqual(kasse.einstellungen.zuletztWaehrung, {});
  });
});
