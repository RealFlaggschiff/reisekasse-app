// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kasseLaden } from '../../app/js/kasse.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

test('Abrechnung: Salden, Vorschläge und „als bezahlt erfassen“ bis alle quitt sind', async () => {
  const kasse = await kasseLaden(speicherImArbeitsspeicher(), testUmgebung());
  const reise = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }, { name: 'Carla' }] });
  const [anna, ben, carla] = reise.personenIds;
  assert.ok(anna && ben && carla);
  await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-19', beschreibung: 'Hotel', betrag: 3000, bezahltVon: anna, fuerPersonen: [anna, ben, carla] });

  const vorher = kasse.abrechnung(reise.id);
  assert.deepEqual(Object.fromEntries(vorher.salden), { [anna]: 2000, [ben]: -1000, [carla]: -1000 });
  assert.deepEqual(vorher.ueberweisungen, [
    { von: ben, an: anna, betrag: 1000 },
    { von: carla, an: anna, betrag: 1000 },
  ]);
  assert.equal(vorher.summe, 3000);

  const jetzt = new Date(2026, 11, 20, 18, 0);
  for (const u of vorher.ueberweisungen) await kasse.ausgleichErfassen(reise.id, u, jetzt);
  const nachher = kasse.abrechnung(reise.id);
  assert.deepEqual([...nachher.salden.values()], [0, 0, 0]);
  assert.deepEqual(nachher.ueberweisungen, []);
  assert.equal(nachher.summe, 3000, 'Zahlungen zählen nicht als Ausgaben');
  const zahlungen = kasse.buchungenDerReise(reise.id).filter((b) => b.art === 'zahlung');
  assert.equal(zahlungen.length, 2);
  assert.ok(zahlungen.every((z) => z.datum === '2026-12-20' && z.zeit === '18:00'));
});
