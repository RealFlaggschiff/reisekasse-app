// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KassenFehler, kasseLaden } from '../../app/js/kasse.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

/** @param {RegExp} text */
const kassenFehler = (text) => (/** @type {unknown} */ f) => f instanceof KassenFehler && text.test(f.message);

async function romMitZweiAusgaben() {
  const db = speicherImArbeitsspeicher();
  const umgebung = testUmgebung();
  const kasse = await kasseLaden(db, umgebung);
  const reise = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }] });
  const [anna = '', ben = ''] = reise.personenIds;
  const hotel = await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-19', beschreibung: 'Hotel', betrag: 3000, bezahltVon: anna, fuerPersonen: [anna, ben] });
  const pizza = await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', zeit: '20:00', beschreibung: 'Pizza', betrag: 1800, bezahltVon: ben, fuerPersonen: [anna, ben] });
  return { db, umgebung, kasse, reise, anna, ben, hotel, pizza };
}

test('Rückgängig: die gelöschte Buchung ist unverändert zurück, an ihrer Stelle und nach dem Neuladen', async () => {
  const { db, umgebung, kasse, reise, hotel, pizza } = await romMitZweiAusgaben();
  const vorher = kasse.abrechnung(reise.id);
  umgebung.weiter(1000);
  await kasse.buchungLoeschen(hotel.id);
  assert.deepEqual(kasse.buchungenDerReise(reise.id).map((b) => b.id), [pizza.id]);

  umgebung.weiter(1000);
  const zurueck = await kasse.buchungWiederherstellen(hotel.id);
  assert.deepEqual(kasse.buchungenDerReise(reise.id).map((b) => b.id), [pizza.id, hotel.id]);
  const { updatedAt, deviceId, ...inhalt } = zurueck;
  const { updatedAt: alt, deviceId: altGeraet, ...inhaltVorher } = hotel;
  assert.deepEqual(inhalt, inhaltVorher, 'alles außer Änderungszeit und Gerät wie vor dem Löschen');
  assert.equal(updatedAt, '2026-12-20T10:00:02.000Z', 'eine neue Fassung, damit der Abgleich die Rücknahme weitergibt');
  assert.ok(alt < updatedAt && deviceId === altGeraet);
  assert.deepEqual(kasse.abrechnung(reise.id), vorher);
  assert.equal((await kasseLaden(db, umgebung)).buchung(hotel.id).deleted, false);
});

test('Rückgängig bei einer nicht gelöschten Buchung ändert nichts', async () => {
  const { kasse, hotel } = await romMitZweiAusgaben();
  const vorher = kasse.buchung(hotel.id);
  assert.equal(await kasse.buchungWiederherstellen(hotel.id), vorher);
});

test('Rückgängig: unbekannte Buchung, abgeschlossene Reise, Person nicht mehr in der Reise', async () => {
  const { kasse, reise, ben, hotel, pizza } = await romMitZweiAusgaben();
  await assert.rejects(kasse.buchungWiederherstellen('gibt-es-nicht'), kassenFehler(/gibt es nicht mehr/));

  await kasse.buchungLoeschen(hotel.id);
  await kasse.reiseAbschliessen(reise.id);
  await assert.rejects(kasse.buchungWiederherstellen(hotel.id), kassenFehler(/„Rom“ ist abgeschlossen/));
  await kasse.reiseWiederOeffnen(reise.id);

  await kasse.buchungLoeschen(pizza.id);
  await kasse.personEntfernen(reise.id, ben);
  await assert.rejects(kasse.buchungWiederherstellen(pizza.id), kassenFehler(/Ben gehört nicht mehr zur Reise/));
  assert.equal(kasse.buchungenDerReise(reise.id).length, 0);
});
