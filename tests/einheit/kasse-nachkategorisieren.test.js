// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { KassenFehler, kasseLaden } from '../../app/js/kasse.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

async function reiseMitAusgaben() {
  const db = speicherImArbeitsspeicher();
  const umgebung = testUmgebung();
  const kasse = await kasseLaden(db, umgebung);
  const reise = await kasse.reiseAnlegen({ name: 'Schweden', basiswaehrung: 'EUR', personen: [{ name: 'Mia' }, { name: 'Jonas' }] });
  /** @param {string} beschreibung @param {number} betrag @param {Partial<import('../../app/js/kasse.js').Entwurf>} [felder] */
  const ausgabe = (beschreibung, betrag, felder) => {
    umgebung.weiter(1000);
    return kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-19', beschreibung, betrag, bezahltVon: reise.personenIds[0] ?? '', fuerPersonen: reise.personenIds, ...felder });
  };
  return { db, umgebung, kasse, reise, ausgabe };
}

/** @param {import('../../app/js/kasse.js').OffeneKategorie[]} offen */
const kurz = (offen) => offen.map((o) => [o.beschreibung, o.ids.length, o.summe, o.kategorie, o.erkannt]);

describe('Kategorien, die noch niemand geprüft hat (7c)', () => {
  test('gleiche Beschreibungen zusammen, nicht erkannte zuerst, dann nach Summe', async () => {
    const { kasse, reise, ausgabe } = await reiseMitAusgaben();
    await ausgabe('Benzin', 2000);
    await ausgabe('Qwertz', 500);
    await ausgabe('Hotel', 9000);
    await ausgabe('  benzin!', 3000);
    await ausgabe('Asdf', 700);
    assert.deepEqual(kurz(kasse.kategorienOffen(reise.id)), [
      ['Asdf', 1, 700, 'sonstiges', false],
      ['Qwertz', 1, 500, 'sonstiges', false],
      ['Hotel', 1, 9000, 'unterkunft', true],
      ['benzin!', 2, 5000, 'auto', true],
    ]);
  });

  test('selbst gewählte, gelöschte und Zahlungen fehlen; ohne Beschreibung steht jede für sich', async () => {
    const { kasse, reise, ausgabe } = await reiseMitAusgaben();
    await ausgabe('Hotel', 9000, { kategorie: 'geschenke' });
    await kasse.buchungLoeschen((await ausgabe('Taxi', 100)).id);
    await ausgabe('', 300, { art: 'zahlung', fuerPersonen: [reise.personenIds[1] ?? ''] });
    await ausgabe('', 200);
    await ausgabe('?!', 100);
    assert.deepEqual(kurz(kasse.kategorienOffen(reise.id)), [['', 1, 200, 'sonstiges', false], ['?!', 1, 100, 'sonstiges', false]]);
  });

  test('Ausgaben von vor Stufe 5 ohne Kategorie bekommen den Vorschlag', async () => {
    const { db, umgebung, kasse, reise, ausgabe } = await reiseMitAusgaben();
    const alt = { ...(await ausgabe('Taxi', 100)) };
    delete alt.kategorie;
    delete alt.kategorieVonHand;
    await db.schreibe('buchungen', alt);
    assert.deepEqual(kurz((await kasseLaden(db, umgebung)).kategorienOffen(reise.id)), [['Taxi', 1, 100, 'transport', true]]);
    assert.equal(kasse.kategorienOffen(reise.id).length, 1);
  });

  test('früher Festgelegtes gilt als erkannt, auch „Sonstiges“', async () => {
    const { kasse, reise, ausgabe } = await reiseMitAusgaben();
    await ausgabe('Qwertz', 500, { kategorie: 'sonstiges' });
    await ausgabe('Asdf', 500, { kategorie: 'geschenke' });
    await ausgabe('Qwertz', 100);
    await ausgabe('asdf', 50);
    assert.deepEqual(kurz(kasse.kategorienOffen(reise.id)), [['Qwertz', 1, 100, 'sonstiges', true], ['asdf', 1, 50, 'geschenke', true]]);
  });
});

describe('Kategorien festlegen (7c)', () => {
  test('mehrere auf einmal, danach nicht mehr offen, auch nach dem Neuladen; sonst ändert sich nichts', async () => {
    const { db, umgebung, kasse, reise, ausgabe } = await reiseMitAusgaben();
    const benzin = await ausgabe('Benzin', 2000);
    const qwertz = await ausgabe('Qwertz', 500);
    const hotel = await ausgabe('Hotel', 9000);
    umgebung.weiter(1000);
    await kasse.kategorienFestlegen(reise.id, [{ ids: [benzin.id], kategorie: 'auto' }, { ids: [qwertz.id], kategorie: 'getraenke' }]);
    for (const k of [kasse, await kasseLaden(db, umgebung)]) {
      assert.deepEqual(k.kategorienOffen(reise.id).map((o) => o.beschreibung), ['Hotel']);
      assert.deepEqual(k.buchung(qwertz.id), { ...qwertz, kategorie: 'getraenke', kategorieVonHand: true, updatedAt: umgebung.jetzt().toISOString() });
      assert.deepEqual(k.buchung(hotel.id), hotel);
      assert.equal(k.kategorieVorschlagen('QWERTZ'), 'getraenke');
    }
  });

  test('geht auch in einer abgeschlossenen Reise; der Abschluss und die Sperre für alles andere bleiben', async () => {
    const { kasse, reise, ausgabe } = await reiseMitAusgaben();
    const taxi = await ausgabe('Taxi', 100);
    await kasse.reiseAbschliessen(reise.id);
    const vorher = kasse.abrechnung(reise.id);
    await kasse.kategorienFestlegen(reise.id, [{ ids: [taxi.id], kategorie: 'geschenke' }]);
    assert.equal(kasse.buchung(taxi.id).kategorie, 'geschenke');
    assert.equal(kasse.reiseStatus(reise.id), 'abgeschlossen');
    assert.deepEqual(kasse.abrechnung(reise.id), vorher);
    await assert.rejects(kasse.buchungLoeschen(taxi.id), KassenFehler);
  });

  test('unbekannte Kategorie, fremde Ausgabe, Zahlung oder Fehler beim Speichern ändern nichts', async () => {
    const { db, kasse, reise, ausgabe } = await reiseMitAusgaben();
    const taxi = await ausgabe('Taxi', 100);
    const zahlung = await ausgabe('', 300, { art: 'zahlung', fuerPersonen: [reise.personenIds[1] ?? ''] });
    const andere = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Lena' }] });
    const gut = { ids: [taxi.id], kategorie: 'geschenke' };
    await assert.rejects(kasse.kategorienFestlegen(reise.id, [gut, { ids: [taxi.id], kategorie: 'quatsch' }]), KassenFehler);
    await assert.rejects(kasse.kategorienFestlegen(reise.id, [gut, { ids: [zahlung.id], kategorie: 'auto' }]), KassenFehler);
    await assert.rejects(kasse.kategorienFestlegen(andere.id, [gut]), KassenFehler);
    db.schreibeMehrere = async () => {
      throw new Error('Speicher voll');
    };
    await assert.rejects(kasse.kategorienFestlegen(reise.id, [gut]), /Speicher voll/);
    assert.deepEqual(kasse.buchung(taxi.id), taxi);
  });
});
