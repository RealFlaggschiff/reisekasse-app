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

describe('Währungen der Reise', () => {
  test('neue Reise hat nur die Basiswährung; hinzufügen in Reihenfolge, doppelt ändert nichts, bleibt nach dem Laden', async () => {
    const { db, kasse, reise } = await kasseMitReise();
    assert.deepEqual(kasse.reiseWaehrungen(reise.id), []);
    await kasse.waehrungHinzufuegen(reise.id, 'THB');
    await kasse.waehrungHinzufuegen(reise.id, 'USD');
    await kasse.waehrungHinzufuegen(reise.id, 'THB');
    const erwartet = [{ code: 'THB', kurs: '' }, { code: 'USD', kurs: '' }];
    assert.deepEqual(kasse.reiseWaehrungen(reise.id), erwartet);
    assert.deepEqual((await kasseLaden(db, testUmgebung())).reiseWaehrungen(reise.id), erwartet);
  });

  test('Basiswährung und unbekannte Codes werden abgelehnt', async () => {
    const { kasse, reise } = await kasseMitReise();
    await assert.rejects(kasse.waehrungHinzufuegen(reise.id, 'EUR'), kassenFehler(/schon die Basiswährung/));
    for (const code of ['XYZ', 'usd', '', 'EURO']) {
      await assert.rejects(kasse.waehrungHinzufuegen(reise.id, code), kassenFehler(/unbekannt/), code);
    }
  });

  test('fester Kurs: setzen, zurück auf Tageskurs, ungültige Kurse abgelehnt', async () => {
    const { kasse, reise } = await kasseMitReise();
    await kasse.waehrungHinzufuegen(reise.id, 'USD');
    await kasse.waehrungKursSetzen(reise.id, 'USD', '1.2');
    assert.deepEqual(kasse.reiseWaehrungen(reise.id), [{ code: 'USD', kurs: '1.2' }]);
    await kasse.waehrungKursSetzen(reise.id, 'USD', '');
    assert.deepEqual(kasse.reiseWaehrungen(reise.id), [{ code: 'USD', kurs: '' }]);
    for (const kurs of ['0', '0.000', '-1', '1,2', 'abc', '1e3']) {
      await assert.rejects(kasse.waehrungKursSetzen(reise.id, 'USD', kurs), kassenFehler(/Kurs/), kurs);
    }
    await assert.rejects(kasse.waehrungKursSetzen(reise.id, 'EUR', '2'), kassenFehler(/Basiswährung/));
  });

  test('eine Ausgabe in neuer Währung nimmt sie in die Reise auf; Zahlungen auch', async () => {
    const { kasse, reise, anna, ben, entwurf } = await kasseMitReise();
    await kasse.buchungSpeichern(entwurf({ waehrung: 'THB', kurs: '36.608' }));
    await kasse.buchungSpeichern(entwurf({ art: 'zahlung', waehrung: 'JPY', kurs: '160', betrag: 1000, bezahltVon: ben, fuerPersonen: [anna] }));
    await kasse.buchungSpeichern(entwurf({ waehrung: 'EUR' }));
    assert.deepEqual(kasse.reiseWaehrungen(reise.id).map((w) => w.code), ['THB', 'JPY']);
  });

  test('entfernen nur, solange keine Buchung sie nutzt; gelöschte zählen nicht', async () => {
    const { kasse, reise, entwurf } = await kasseMitReise();
    await kasse.waehrungHinzufuegen(reise.id, 'USD');
    const b = await kasse.buchungSpeichern(entwurf({ waehrung: 'THB', kurs: '36.608' }));
    await assert.rejects(kasse.waehrungEntfernen(reise.id, 'THB'), kassenFehler(/kommt in Ausgaben vor/));
    await kasse.waehrungEntfernen(reise.id, 'USD');
    await kasse.buchungLoeschen(b.id);
    await kasse.waehrungEntfernen(reise.id, 'THB');
    assert.deepEqual(kasse.reiseWaehrungen(reise.id), []);
  });

  test('ältere Reisen ohne Liste zeigen die Währungen ihrer Buchungen', async () => {
    const { db, kasse, reise, entwurf } = await kasseMitReise();
    await kasse.buchungSpeichern(entwurf({ waehrung: 'THB', kurs: '36.608' }));
    const gespeichert = /** @type {Record<string, unknown>} */ (db.daten.reisen.get(reise.id));
    delete gespeichert.waehrungen;
    assert.deepEqual((await kasseLaden(db, testUmgebung())).reiseWaehrungen(reise.id), [{ code: 'THB', kurs: '' }]);
  });

  test('wird eine Reisewährung zur Basiswährung, fällt sie aus der Liste', async () => {
    const { kasse, reise } = await kasseMitReise();
    await kasse.waehrungHinzufuegen(reise.id, 'USD');
    await kasse.waehrungHinzufuegen(reise.id, 'THB');
    await kasse.reiseAendern(reise.id, { basiswaehrung: 'USD' });
    assert.deepEqual(kasse.reiseWaehrungen(reise.id).map((w) => w.code), ['THB']);
  });
});
