// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kasseLaden } from '../../app/js/kasse.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

async function alpen() {
  const kasse = await kasseLaden(speicherImArbeitsspeicher(), testUmgebung());
  const reise = await kasse.reiseAnlegen({ name: 'Alpen', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }, { name: 'Jürgen' }] });
  const [anna = '', ben = '', juergen = ''] = reise.personenIds;
  /** @param {Partial<import('../../app/js/kasse.js').Entwurf>} f */
  const buchen = (f) =>
    kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', beschreibung: '', betrag: 1000, bezahltVon: anna, fuerPersonen: [anna, ben, juergen], ...f });
  const skipass = await buchen({ datum: '2026-12-19', beschreibung: 'Skipass', betrag: 9000 });
  const fondue = await buchen({ zeit: '19:30', beschreibung: 'Käsefondue', betrag: 3660, bezahltVon: ben, kategorie: 'essen' });
  const huette = await buchen({ datum: '2026-12-21', beschreibung: 'Übernachtung Hütte', betrag: 15000, waehrung: 'CHF', kurs: '0.95', bezahltVon: juergen, fuerPersonen: [juergen] });
  const zahlung = await buchen({ art: 'zahlung', datum: '2026-12-21', beschreibung: 'Bar', betrag: 2000, bezahltVon: ben, fuerPersonen: [anna] });
  const geloescht = await buchen({ beschreibung: 'Skipass Kinder', betrag: 4000 });
  await kasse.buchungLoeschen(geloescht.id);
  return { kasse, reise, skipass, fondue, huette, zahlung };
}

test('Suche: Beschreibung, Betrag, Personen, Kategorie und Währung; Reihenfolge wie in der Liste', async () => {
  const { kasse, reise, skipass, fondue, huette, zahlung } = await alpen();
  /** @param {string} begriff */
  const ids = (begriff) => kasse.buchungenSuchen(reise.id, begriff).map((b) => b.id);
  /** @type {[string, string[]][]} */
  const faelle = [
    ['', [huette.id, zahlung.id, fondue.id, skipass.id]],
    ['   ', [huette.id, zahlung.id, fondue.id, skipass.id]],
    ['skipass', [skipass.id]],
    ['SKI', [skipass.id]],
    ['fondue', [fondue.id]],
    ['kaesefondue', [fondue.id]],
    ['käse', [fondue.id]],
    ['hutte', [huette.id]],
    ['huette', [huette.id]],
    ['36,60', [fondue.id]],
    ['36.60', [fondue.id]],
    ['90', [skipass.id]],
    ['150', [huette.id]],
    ['chf', [huette.id]],
    ['jurgen', [huette.id, fondue.id, skipass.id]],
    ['ben anna', [zahlung.id, fondue.id, skipass.id]],
    ['ben fondue', [fondue.id]],
    ['restaurant', [fondue.id]],
    ['unterkunft', [huette.id]],
    ['zahlung', [zahlung.id]],
    ['bar', [zahlung.id]],
    ['kinder', []],
    ['xyz', []],
    ['<script>', []],
  ];
  for (const [begriff, erwartet] of faelle) assert.deepEqual(ids(begriff), erwartet, begriff);
});

test('Suche in einer unbekannten Reise: verständliche Meldung', async () => {
  const { kasse } = await alpen();
  assert.throws(() => kasse.buchungenSuchen('gibt-es-nicht', 'x'), /gibt es nicht mehr/);
});

/** @param {[number, string][]} ausgaben Betrag in Cent und Beschreibung */
async function mitBetraegen(ausgaben) {
  const kasse = await kasseLaden(speicherImArbeitsspeicher(), testUmgebung());
  const reise = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] });
  for (const [betrag, beschreibung] of ausgaben) {
    await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', beschreibung, betrag, bezahltVon: reise.personenIds[0] ?? '', fuerPersonen: reise.personenIds });
  }
  /** @param {string} begriff */
  return (begriff) => kasse.buchungenSuchen(reise.id, begriff).map((b) => b.betrag).sort((a, b) => a - b);
}

test('Betrag mit Komma oder Punkt zählt als Ganzes, von vorne gelesen', async () => {
  const suchen = await mitBetraegen([[1250, 'Eis'], [5012, 'Eis'], [11250, 'Eis'], [125050, 'Eis'], [12500, 'Eis'], [700, 'Bus 12.50 Uhr']]);
  /** @type {[string, number[]][]} */
  const faelle = [
    ['12,50', [1250]],
    ['12.50', [700, 1250]],
    ['12,5', [1250]],
    ['12,', [1250]],
    ['12,50€', [1250]],
    ['12,50 €', [1250]],
    ['eis 12,50', [1250]],
    ['1.250,50', [125050]],
    ['1250,50', [125050]],
    ['1.250', [125050]],
    ['50,12', [5012]],
    ['2,50', []],
    ['125', [12500, 125050]],
  ];
  for (const [begriff, erwartet] of faelle) assert.deepEqual(suchen(begriff), erwartet, begriff);
});

test('Suche nur aus Zeichen, die sonst nicht zählen, sucht wörtlich statt alles zu zeigen', async () => {
  const suchen = await mitBetraegen([[100, 'Pizza 🍕'], [200, 'Endlich da!!'], [300, '寿司']]);
  assert.deepEqual(suchen('!!'), [200]);
  assert.deepEqual(suchen('🍕'), [100]);
  assert.deepEqual(suchen('寿司'), [300]);
  assert.deepEqual(suchen('??'), []);
  assert.deepEqual(suchen('€'), [100, 200, 300], 'steht bei jedem Betrag');
  assert.deepEqual(suchen('pizza !!'), [100], 'neben einem Wort zählen Satzzeichen nicht');
});
