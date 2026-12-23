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

test('Saldo je Person nachvollziehen: Einzelposten in zeitlicher Reihenfolge, Summen ergeben genau den Saldo', async () => {
  const kasse = await kasseLaden(speicherImArbeitsspeicher(), testUmgebung());
  const reise = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }, { name: 'Carla' }] });
  const [anna, ben, carla] = reise.personenIds;
  assert.ok(anna && ben && carla);
  /** @param {Partial<import('../../app/js/kasse.js').Entwurf>} f */
  const buchen = (f) =>
    kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', beschreibung: '', betrag: 1000, bezahltVon: anna, fuerPersonen: [anna, ben, carla], ...f });
  const pizza = await buchen({ datum: '2026-12-20', zeit: '20:00', beschreibung: 'Pizza', betrag: 1000 });
  const hotel = await buchen({ datum: '2026-12-19', beschreibung: 'Hotel', betrag: 120000, waehrung: 'THB', kurs: '36.608', bezahltVon: ben });
  const taxi = await buchen({ datum: '2026-12-20', zeit: '09:00', beschreibung: 'Taxi', betrag: 790, bezahltVon: carla, fuerPersonen: [ben, carla] });
  const zahlung = await buchen({ art: 'zahlung', datum: '2026-12-21', betrag: 500, bezahltVon: carla, fuerPersonen: [anna] });

  const a = kasse.saldoNachvollziehen(reise.id, anna);
  assert.deepEqual(a.bezahlt.map((p) => [p.buchung.id, p.betrag]), [[pizza.id, 1000]]);
  assert.deepEqual(a.verbraucht.map((p) => [p.buchung.id, p.betrag]), [[hotel.id, 1092], [pizza.id, 334]], 'Anna trug schon den Restcent der Pizza, beim Hotel (32,78 €) sind Ben und Carla dran');
  assert.deepEqual(a.zahlungen.map((p) => [p.buchung.id, p.betrag]), [[zahlung.id, -500]]);
  assert.deepEqual([a.summeBezahlt, a.summeVerbraucht, a.summeZahlungen, a.saldo], [1000, 1426, -500, -926]);

  const c = kasse.saldoNachvollziehen(reise.id, carla);
  assert.deepEqual(c.verbraucht.map((p) => [p.buchung.id, p.betrag]), [[hotel.id, 1093], [taxi.id, 395], [pizza.id, 333]]);
  assert.deepEqual(c.zahlungen.map((p) => p.betrag), [500]);

  const { salden } = kasse.abrechnung(reise.id);
  for (const id of reise.personenIds) {
    const n = kasse.saldoNachvollziehen(reise.id, id);
    assert.equal(n.saldo, salden.get(id), id);
    assert.equal(n.summeBezahlt - n.summeVerbraucht + n.summeZahlungen, n.saldo);
  }
  assert.throws(() => kasse.saldoNachvollziehen(reise.id, 'fremd'), /gehört nicht zur Reise/);
});
