// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { KassenFehler, kasseLaden } from '../../app/js/kasse.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

async function kasseMitReise() {
  const db = speicherImArbeitsspeicher();
  const umgebung = testUmgebung();
  const kasse = await kasseLaden(db, umgebung);
  const reise = await kasse.reiseAnlegen({ name: 'Alpen', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }] });
  const [anna, ben] = reise.personenIds;
  assert.ok(anna && ben);
  /** @param {Partial<import('../../app/js/kasse.js').Entwurf>} felder */
  const entwurf = (felder) => ({
    reiseId: reise.id, art: /** @type {const} */ ('ausgabe'), datum: '2026-12-19', beschreibung: 'Hütte', betrag: 5000, bezahltVon: anna, fuerPersonen: [anna, ben], ...felder,
  });
  return { db, umgebung, kasse, reise, anna, ben, entwurf };
}

/** @param {RegExp} meldung */
const kassenFehler = (meldung) => (/** @type {unknown} */ f) => f instanceof KassenFehler && meldung.test(f.message);

describe('Kategorie beim Speichern', () => {
  test('ohne eigene Wahl wählt die Kasse die Kategorie aus der Beschreibung', async () => {
    const { kasse, entwurf } = await kasseMitReise();
    const b = await kasse.buchungSpeichern(entwurf({}));
    assert.deepEqual([b.kategorie, b.kategorieVonHand], ['unterkunft', false]);
  });

  test('ohne Treffer und ohne Beschreibung bleibt Sonstiges', async () => {
    const { kasse, entwurf } = await kasseMitReise();
    assert.equal((await kasse.buchungSpeichern(entwurf({ beschreibung: 'xyz' }))).kategorie, 'sonstiges');
    assert.equal((await kasse.buchungSpeichern(entwurf({ beschreibung: '' }))).kategorie, 'sonstiges');
  });

  test('eine selbst gewählte Kategorie wird gespeichert und als selbst gewählt markiert', async () => {
    const { kasse, entwurf } = await kasseMitReise();
    const b = await kasse.buchungSpeichern(entwurf({ kategorie: 'essen' }));
    assert.deepEqual([b.kategorie, b.kategorieVonHand], ['essen', true]);
  });

  test('eine unbekannte Kategorie wird abgelehnt', async () => {
    const { kasse, entwurf } = await kasseMitReise();
    for (const kategorie of ['gibtsnicht', 'Essen', '']) {
      await assert.rejects(kasse.buchungSpeichern(entwurf({ kategorie })), kassenFehler(/Kategorie/));
    }
  });

  test('Zahlungen haben keine Kategorie, auch wenn eine mitkommt', async () => {
    const { kasse, entwurf, ben } = await kasseMitReise();
    const z = await kasse.buchungSpeichern(entwurf({ art: 'zahlung', beschreibung: 'Hotel', fuerPersonen: [ben], kategorie: 'essen' }));
    assert.equal('kategorie' in z, false);
    assert.equal('kategorieVonHand' in z, false);
  });

  test('beim Bearbeiten folgt eine automatische Kategorie der neuen Beschreibung', async () => {
    const { kasse, entwurf } = await kasseMitReise();
    const alt = await kasse.buchungSpeichern(entwurf({}));
    const neu = await kasse.buchungSpeichern(entwurf({ beschreibung: 'Pizza' }), alt.id);
    assert.deepEqual([neu.kategorie, neu.kategorieVonHand], ['essen', false]);
  });

  test('beim Bearbeiten bleibt eine selbst gewählte Kategorie, auch ohne erneute Wahl', async () => {
    const { kasse, entwurf } = await kasseMitReise();
    const alt = await kasse.buchungSpeichern(entwurf({ kategorie: 'geschenke' }));
    const neu = await kasse.buchungSpeichern(entwurf({ beschreibung: 'Pizza' }), alt.id);
    assert.deepEqual([neu.kategorie, neu.kategorieVonHand], ['geschenke', true]);
  });

  test('eine ältere Ausgabe ohne Kategorie bekommt beim Bearbeiten eine automatische', async () => {
    const { db, umgebung, kasse, entwurf } = await kasseMitReise();
    const b = await kasse.buchungSpeichern(entwurf({}));
    const { kategorie, kategorieVonHand, ...alt } = b;
    await db.schreibe('buchungen', alt);
    const neu = await kasseLaden(db, umgebung);
    assert.equal(neu.buchung(b.id).kategorie, undefined);
    const bearbeitet = await neu.buchungSpeichern(entwurf({ beschreibung: 'Bier' }), b.id);
    assert.deepEqual([bearbeitet.kategorie, bearbeitet.kategorieVonHand], ['getraenke', false]);
  });

  test('die Kategorie übersteht das Neuladen', async () => {
    const { db, umgebung, kasse, entwurf } = await kasseMitReise();
    const b = await kasse.buchungSpeichern(entwurf({ kategorie: 'shopping' }));
    const neu = await kasseLaden(db, umgebung);
    assert.deepEqual([neu.buchung(b.id).kategorie, neu.buchung(b.id).kategorieVonHand], ['shopping', true]);
  });
});

describe('Frühere Ausgaben gehen vor', () => {
  test('eine selbst gewählte Kategorie gilt für dieselbe Beschreibung, auch in einer anderen Reise', async () => {
    const { kasse, entwurf, anna, ben } = await kasseMitReise();
    await kasse.buchungSpeichern(entwurf({ beschreibung: 'Tuk-Tuk zum Markt', kategorie: 'aktivitaeten' }));
    assert.equal(kasse.kategorieVorschlagen('tuk-tuk  zum markt'), 'aktivitaeten');
    const zweite = await kasse.reiseAnlegen({ name: 'Bangkok', basiswaehrung: 'EUR', personen: [{ id: anna }, { id: ben }] });
    const b = await kasse.buchungSpeichern(entwurf({ reiseId: zweite.id, beschreibung: 'Tuk-Tuk zum Markt' }));
    assert.deepEqual([b.kategorie, b.kategorieVonHand], ['aktivitaeten', false]);
  });

  test('nur bei gleicher Beschreibung, ähnliche zählen nicht', async () => {
    const { kasse, entwurf } = await kasseMitReise();
    await kasse.buchungSpeichern(entwurf({ beschreibung: 'Tuk-Tuk zum Markt', kategorie: 'aktivitaeten' }));
    assert.equal(kasse.kategorieVorschlagen('Tuk-Tuk'), 'transport');
  });

  test('die zuletzt geänderte Wahl gewinnt', async () => {
    const { umgebung, kasse, entwurf } = await kasseMitReise();
    await kasse.buchungSpeichern(entwurf({ beschreibung: 'Stand am Strand', kategorie: 'essen' }));
    umgebung.weiter(1000);
    await kasse.buchungSpeichern(entwurf({ beschreibung: 'Stand am Strand', kategorie: 'shopping' }));
    assert.equal(kasse.kategorieVorschlagen('Stand am Strand'), 'shopping');
  });

  test('automatisch gewählte und gelöschte Ausgaben zählen nicht', async () => {
    const { kasse, entwurf } = await kasseMitReise();
    const geloescht = await kasse.buchungSpeichern(entwurf({ beschreibung: 'Hotel', kategorie: 'shopping' }));
    await kasse.buchungLoeschen(geloescht.id);
    await kasse.buchungSpeichern(entwurf({ beschreibung: 'Hotel' }));
    assert.equal(kasse.kategorieVorschlagen('Hotel'), 'unterkunft');
  });

  test('ohne Beschreibung gibt es keinen Vorrang', async () => {
    const { kasse, entwurf } = await kasseMitReise();
    await kasse.buchungSpeichern(entwurf({ beschreibung: '', kategorie: 'essen' }));
    assert.equal(kasse.kategorieVorschlagen(''), 'sonstiges');
  });
});

describe('Auswertung über die Kasse', () => {
  test('rechnet mit den Ausgaben der Reise und ihren Kategorien', async () => {
    const { kasse, reise, entwurf, ben } = await kasseMitReise();
    await kasse.buchungSpeichern(entwurf({}));
    await kasse.buchungSpeichern(entwurf({ beschreibung: 'Bier', betrag: 1000, fuerPersonen: [ben] }));
    const geloescht = await kasse.buchungSpeichern(entwurf({ beschreibung: 'Taxi' }));
    await kasse.buchungLoeschen(geloescht.id);
    const a = kasse.auswertung(reise.id);
    assert.equal(a.summe, 6000);
    assert.deepEqual(a.kategorien.map((k) => [k.id, k.summe]), [['unterkunft', 5000], ['getraenke', 1000]]);
    assert.deepEqual(a.personen.map((p) => p.summe), [2500, 3500]);
  });

  test('eine unbekannte Reise gibt eine verständliche Meldung', async () => {
    const { kasse } = await kasseMitReise();
    assert.throws(() => kasse.auswertung('gibt-es-nicht'), kassenFehler(/Reise/));
  });
});
