// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { auswertungBerechnen, prozenteVerteilen } from '../../app/js/auswertung.js';

const reise = { id: 'r1', personenIds: ['anna', 'ben', 'carla'] };

let zaehler = 0;
/**
 * @param {Partial<import('../../app/js/auswertung.js').AuswertungsBuchung>} felder
 * @returns {import('../../app/js/auswertung.js').AuswertungsBuchung}
 */
function buchung(felder) {
  return {
    id: `b${++zaehler}`, createdAt: '2026-12-19T10:00:00.000Z', reiseId: 'r1', art: 'ausgabe', datum: '2026-12-19', betragBasis: 3000, bezahltVon: 'anna',
    fuerPersonen: ['anna', 'ben', 'carla'], deleted: false, kategorie: 'essen', ...felder,
  };
}

describe('Auswertung nach Kategorien', () => {
  test('Summe, Anteil und Anzahl je Kategorie, die teuerste oben', () => {
    const a = auswertungBerechnen(reise, [
      buchung({ kategorie: 'essen', betragBasis: 3000 }),
      buchung({ kategorie: 'unterkunft', betragBasis: 12000 }),
      buchung({ kategorie: 'essen', betragBasis: 2000 }),
      buchung({ kategorie: 'transport', betragBasis: 1000 }),
    ]);
    assert.equal(a.summe, 18000);
    assert.equal(a.anzahl, 4);
    assert.deepEqual(a.kategorien, [
      { id: 'unterkunft', summe: 12000, prozent: 67, anzahl: 1 },
      { id: 'essen', summe: 5000, prozent: 28, anzahl: 2 },
      { id: 'transport', summe: 1000, prozent: 5, anzahl: 1 },
    ]);
  });

  test('Zahlungen, gelöschte Ausgaben und andere Reisen zählen nicht', () => {
    const a = auswertungBerechnen(reise, [
      buchung({ betragBasis: 1000 }),
      buchung({ art: 'zahlung', betragBasis: 5000, fuerPersonen: ['ben'], kategorie: undefined }),
      buchung({ deleted: true, betragBasis: 7000 }),
      buchung({ reiseId: 'r2', betragBasis: 9000 }),
    ]);
    assert.equal(a.summe, 1000);
    assert.equal(a.anzahl, 1);
    assert.deepEqual(a.kategorien.map((k) => k.id), ['essen']);
  });

  test('ohne Kategorie oder mit unbekannter Kategorie zählt „Sonstiges“', () => {
    const a = auswertungBerechnen(reise, [buchung({ kategorie: undefined, betragBasis: 100 }), buchung({ kategorie: 'tauchen', betragBasis: 200 })]);
    assert.deepEqual(a.kategorien, [{ id: 'sonstiges', summe: 300, prozent: 100, anzahl: 2 }]);
  });

  test('bei gleicher Summe gilt die Reihenfolge der Kategorienliste', () => {
    const a = auswertungBerechnen(reise, [buchung({ kategorie: 'getraenke', betragBasis: 500 }), buchung({ kategorie: 'unterkunft', betragBasis: 500 })]);
    assert.deepEqual(a.kategorien.map((k) => k.id), ['unterkunft', 'getraenke']);
  });

  test('ohne Ausgaben ist alles leer und null', () => {
    const a = auswertungBerechnen(reise, []);
    assert.deepEqual(
      { summe: a.summe, anzahl: a.anzahl, kategorien: a.kategorien, tage: a.tage, tageAnzahl: a.tageAnzahl, proTag: a.proTag, proPerson: a.proPerson },
      { summe: 0, anzahl: 0, kategorien: [], tage: [], tageAnzahl: 0, proTag: 0, proPerson: 0 },
    );
    assert.deepEqual(a.personen.map((p) => [p.personId, p.summe, p.kategorien]), [['anna', 0, []], ['ben', 0, []], ['carla', 0, []]]);
  });
});

describe('Prozente', () => {
  test('ergeben zusammen immer genau 100, der größte Rest bekommt den Punkt, bei Gleichstand der erste', () => {
    assert.deepEqual(prozenteVerteilen([1, 1, 1]), [34, 33, 33]);
    assert.deepEqual(prozenteVerteilen([18600, 790]), [96, 4]);
    assert.deepEqual(prozenteVerteilen([995, 5]), [100, 0]);
    assert.deepEqual(prozenteVerteilen([1, 1000000]), [0, 100]);
  });

  test('einer allein hat 100, leere Liste und nur Nullen ergeben keine Prozente', () => {
    assert.deepEqual(prozenteVerteilen([42]), [100]);
    assert.deepEqual(prozenteVerteilen([]), []);
    assert.deepEqual(prozenteVerteilen([0, 0]), [0, 0]);
  });

  test('sehr große Beträge rechnen ohne Rundungsfehler', () => {
    const gross = Number.MAX_SAFE_INTEGER;
    const p = prozenteVerteilen([gross, gross, gross]);
    assert.equal(p.reduce((s, x) => s + x, 0), 100);
  });
});

describe('Verbrauch je Person', () => {
  test('jede Person mit ihren Anteilen, aufgeteilt nach Kategorien, in der Reihenfolge der Reise', () => {
    const a = auswertungBerechnen(reise, [
      buchung({ kategorie: 'unterkunft', betragBasis: 9000 }),
      buchung({ kategorie: 'essen', betragBasis: 1001, fuerPersonen: ['ben', 'carla'] }),
      buchung({ kategorie: 'getraenke', betragBasis: 400, fuerPersonen: ['carla'], bezahltVon: 'ben' }),
    ]);
    assert.deepEqual(a.personen, [
      { personId: 'anna', summe: 3000, kategorien: [{ id: 'unterkunft', summe: 3000 }] },
      { personId: 'ben', summe: 3501, kategorien: [{ id: 'unterkunft', summe: 3000 }, { id: 'essen', summe: 501 }] },
      { personId: 'carla', summe: 3900, kategorien: [{ id: 'unterkunft', summe: 3000 }, { id: 'essen', summe: 500 }, { id: 'getraenke', summe: 400 }] },
    ]);
    assert.equal(a.personen.reduce((s, p) => s + p.summe, 0), a.summe);
  });

  test('wer bezahlt hat, spielt keine Rolle, nur wer verbraucht hat', () => {
    const a = auswertungBerechnen(reise, [buchung({ bezahltVon: 'anna', fuerPersonen: ['ben'], betragBasis: 500 })]);
    assert.deepEqual(a.personen.map((p) => p.summe), [0, 500, 0]);
  });
});

describe('Ausgaben je Tag und Durchschnitt', () => {
  test('jeder Tag von der ersten bis zur letzten Ausgabe, auch Tage ohne Ausgaben, älteste zuerst', () => {
    const a = auswertungBerechnen(reise, [
      buchung({ datum: '2026-12-31', betragBasis: 600 }),
      buchung({ datum: '2026-12-29', betragBasis: 100 }),
      buchung({ datum: '2027-01-01', betragBasis: 300 }),
      buchung({ datum: '2026-12-29', betragBasis: 200 }),
    ]);
    assert.deepEqual(a.tage, [
      { datum: '2026-12-29', summe: 300 },
      { datum: '2026-12-30', summe: 0 },
      { datum: '2026-12-31', summe: 600 },
      { datum: '2027-01-01', summe: 300 },
    ]);
    assert.equal(a.tageAnzahl, 4);
    assert.equal(a.proTag, 300);
    assert.equal(a.proPerson, 400);
  });

  test('Durchschnitte werden kaufmännisch auf die kleinste Einheit gerundet', () => {
    const a = auswertungBerechnen(reise, [buchung({ datum: '2026-12-19', betragBasis: 1000 }), buchung({ datum: '2026-12-20', betragBasis: 1 })]);
    assert.equal(a.proTag, 501);
    assert.equal(a.proPerson, 334);
  });

  test('über den Monats- und Schaltjahreswechsel', () => {
    const a = auswertungBerechnen(reise, [buchung({ datum: '2028-02-28' }), buchung({ datum: '2028-03-01' })]);
    assert.deepEqual(a.tage.map((t) => t.datum), ['2028-02-28', '2028-02-29', '2028-03-01']);
  });

  test('bei einer sehr langen Spanne (z. B. Tippfehler im Jahr) nur die Tage mit Ausgaben', () => {
    const a = auswertungBerechnen(reise, [buchung({ datum: '2026-12-19' }), buchung({ datum: '2062-12-19' })]);
    assert.deepEqual(a.tage.map((t) => t.datum), ['2026-12-19', '2062-12-19']);
    assert.ok(a.tageAnzahl > 13000);
  });

  test('eine Reise ohne Personen teilt nicht durch null', () => {
    const a = auswertungBerechnen({ id: 'r1', personenIds: [] }, []);
    assert.equal(a.proPerson, 0);
  });
});
