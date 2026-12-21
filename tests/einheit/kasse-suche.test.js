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
    ['essen', [fondue.id]],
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
