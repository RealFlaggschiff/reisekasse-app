// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { KassenFehler, kasseLaden } from '../../app/js/kasse.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

async function kasseMitReise() {
  const db = speicherImArbeitsspeicher();
  const umgebung = testUmgebung();
  const kasse = await kasseLaden(db, umgebung);
  const reise = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }, { name: 'Carla' }] });
  const [anna, ben, carla] = kasse.personenDerReise(reise).map((p) => p.id);
  assert.ok(anna && ben && carla);
  return { db, umgebung, kasse, reise, anna, ben, carla };
}

describe('Restcents gerecht verteilen (4i)', () => {
  test('mehrere krumme Ausgaben: Salden, Auswertung und Vorschau weichen höchstens 1 Cent ab', async () => {
    const { kasse, umgebung, reise, anna, ben, carla } = await kasseMitReise();
    const dora = await kasse.personHinzufuegen(reise.id, 'Dora');
    const alle = [anna, ben, carla];
    /** @param {number} betrag @param {string} datum */
    const neu = async (betrag, datum) => {
      umgebung.weiter(1000);
      return kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum, beschreibung: '', betrag, bezahltVon: dora.id, fuerPersonen: alle });
    };
    await neu(2000, '2026-12-20');
    const zweite = await neu(1001, '2026-12-18');
    await neu(550, '2026-12-19');

    const { salden } = kasse.abrechnung(reise.id);
    assert.deepEqual(alle.map((p) => salden.get(p)), [-1184, -1184, -1183]);
    assert.deepEqual(kasse.auswertung(reise.id).personen.map((p) => p.summe), [1184, 1184, 1183, 0]);

    // Vorschau einer neuen Ausgabe: Carla ist mit dem Restcent dran, und genau so wird gespeichert.
    const vorschau = kasse.anteileVorschau(reise.id, 1000, alle);
    assert.deepEqual([...vorschau.values()], [333, 333, 334]);
    await neu(1000, '2026-12-01');
    assert.deepEqual(alle.map((p) => kasse.abrechnung(reise.id).salden.get(p)), [-1517, -1517, -1517]);

    // Beim Bearbeiten behält die Ausgabe ihren Platz in der Reihenfolge.
    const vorher = kasse.saldoNachvollziehen(reise.id, ben).verbraucht.find((p) => p.buchung.id === zweite.id)?.betrag;
    assert.equal(kasse.anteileVorschau(reise.id, 1001, alle, zweite.id).get(ben), vorher);
  });
});

describe('Ausgaben speichern', () => {
  test('neue Ausgabe in der Basiswährung mit Kurs 1', async () => {
    const { db, kasse, reise, anna, ben, carla } = await kasseMitReise();
    const b = await kasse.buchungSpeichern({
      reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', beschreibung: ' Abendessen ', betrag: 6320, bezahltVon: anna, fuerPersonen: [anna, ben, carla],
    });
    assert.equal(b.beschreibung, 'Abendessen');
    assert.equal(b.waehrung, 'EUR');
    assert.equal(b.kurs, '1');
    assert.equal(b.betragBasis, 6320);
    assert.equal(b.deleted, false);
    assert.equal(db.daten.buchungen.size, 1);
    assert.deepEqual(kasse.buchungenDerReise(reise.id).map((x) => x.id), [b.id]);
  });

  test('Personen werden in die Reihenfolge der Reise gebracht', async () => {
    const { kasse, reise, anna, carla } = await kasseMitReise();
    const b = await kasse.buchungSpeichern({
      reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', beschreibung: '', betrag: 100, bezahltVon: anna, fuerPersonen: [carla, anna],
    });
    assert.deepEqual(b.fuerPersonen, [anna, carla]);
  });

  test('bearbeiten behält ID und Anlagezeit, Liste zeigt die neue Fassung', async () => {
    const { kasse, umgebung, reise, anna, ben } = await kasseMitReise();
    const alt = await kasse.buchungSpeichern({
      reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', beschreibung: 'Taxi', betrag: 1000, bezahltVon: anna, fuerPersonen: [anna, ben],
    });
    umgebung.weiter(5000);
    const neu = await kasse.buchungSpeichern({ ...alt, betrag: 1200 }, alt.id);
    assert.equal(neu.id, alt.id);
    assert.equal(neu.createdAt, alt.createdAt);
    assert.notEqual(neu.updatedAt, alt.updatedAt);
    assert.equal(kasse.buchungenDerReise(reise.id)[0]?.betrag, 1200);
  });

  test('löschen setzt die Löschmarkierung und nimmt die Buchung aus der Liste', async () => {
    const { db, kasse, reise, anna } = await kasseMitReise();
    const b = await kasse.buchungSpeichern({
      reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', beschreibung: 'Taxi', betrag: 1000, bezahltVon: anna, fuerPersonen: [anna],
    });
    await kasse.buchungLoeschen(b.id);
    assert.deepEqual(kasse.buchungenDerReise(reise.id), []);
    assert.equal(/** @type {any} */ (db.daten.buchungen.get(b.id)).deleted, true);
    await assert.rejects(kasse.buchungSpeichern({ ...b }, b.id), /gibt es nicht mehr/);
  });

  test('Liste: neuester Tag zuerst, am selben Tag zuletzt erfasste zuerst', async () => {
    const { kasse, umgebung, reise, anna } = await kasseMitReise();
    /** @param {string} beschreibung @param {string} datum */
    const neu = async (beschreibung, datum) => {
      umgebung.weiter(1000);
      await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum, beschreibung, betrag: 100, bezahltVon: anna, fuerPersonen: [anna] });
    };
    await neu('a', '2026-12-19');
    await neu('b', '2026-12-20');
    await neu('c', '2026-12-18');
    await neu('d', '2026-12-20');
    assert.deepEqual(kasse.buchungenDerReise(reise.id).map((b) => b.beschreibung), ['d', 'b', 'a', 'c']);
  });

  test('Liste: am selben Tag nach Uhrzeit, die neueste oben; ohne Uhrzeit darunter, zuletzt erfasste zuerst', async () => {
    const { kasse, umgebung, reise, anna } = await kasseMitReise();
    /** @param {string} beschreibung @param {string} datum @param {string} [zeit] */
    const neu = async (beschreibung, datum, zeit) => {
      umgebung.weiter(1000);
      await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum, zeit, beschreibung, betrag: 100, bezahltVon: anna, fuerPersonen: [anna] });
    };
    await neu('a', '2026-12-20', '09:15');
    await neu('b', '2026-12-20', '18:00');
    await neu('c', '2026-12-20');
    await neu('d', '2026-12-20');
    await neu('e', '2026-12-21', '07:00');
    await neu('f', '2026-12-20', '18:00');
    await neu('g', '2026-12-20', '00:00');
    assert.deepEqual(kasse.buchungenDerReise(reise.id).map((b) => b.beschreibung), ['e', 'f', 'b', 'a', 'g', 'd', 'c']);
  });

  test('Uhrzeit wird gespeichert, ist freiwillig und lässt sich beim Bearbeiten wieder entfernen', async () => {
    const { db, kasse, reise, anna } = await kasseMitReise();
    const entwurf = { reiseId: reise.id, art: /** @type {const} */ ('ausgabe'), datum: '2026-12-20', beschreibung: '', betrag: 100, bezahltVon: anna, fuerPersonen: [anna] };
    const mit = await kasse.buchungSpeichern({ ...entwurf, zeit: '23:59' });
    assert.equal(mit.zeit, '23:59');
    assert.equal(/** @type {any} */ (db.daten.buchungen.get(mit.id)).zeit, '23:59');
    const ohne = await kasse.buchungSpeichern({ ...entwurf, zeit: '' }, mit.id);
    assert.equal(ohne.zeit, '');
    assert.equal((await kasse.buchungSpeichern(entwurf)).zeit, '');
  });

  test('ungültige Uhrzeiten werden abgelehnt', async () => {
    const { kasse, reise, anna } = await kasseMitReise();
    for (const zeit of ['7:05', '24:00', '12:60', '12:5', 'ab:cd', '12:00:00']) {
      await assert.rejects(
        kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', zeit, beschreibung: '', betrag: 100, bezahltVon: anna, fuerPersonen: [anna] }),
        (f) => f instanceof KassenFehler && /Uhrzeit ist ungültig/.test(f.message),
        zeit,
      );
    }
  });

  test('Person mit Ausgaben lässt sich nicht aus der Reise entfernen', async () => {
    const { kasse, reise, anna, ben } = await kasseMitReise();
    await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', beschreibung: '', betrag: 100, bezahltVon: anna, fuerPersonen: [ben] });
    await assert.rejects(kasse.personEntfernen(reise.id, ben), /kommt in Ausgaben vor/);
    await assert.rejects(kasse.reiseAendern(reise.id, { basiswaehrung: 'CHF' }), /Basiswährung/);
  });

  const ungueltig = [
    { name: 'negativer Betrag', aenderung: { betrag: -5 }, meldung: /kleiner als 0/ },
    { name: 'Zahlung über 0 €', aenderung: { art: 'zahlung', betrag: 0 }, meldung: /größer als 0/ },
    { name: 'umgerechnet weniger als ein Cent', aenderung: { betrag: 1, waehrung: 'VND', kurs: '27000' }, meldung: /weniger als/ },
    { name: 'Kommabetrag', aenderung: { betrag: 1.5 }, meldung: /Betrag/ },
    { name: 'ungültiges Datum', aenderung: { datum: '2026-02-30' }, meldung: /Datum/ },
    { name: 'niemand ausgewählt', aenderung: { fuerPersonen: [] }, meldung: /für wen/ },
    { name: 'unbekannter Zahler', aenderung: { bezahltVon: 'fremd' }, meldung: /bezahlt/ },
    { name: 'unbekannte Person bei „für“', aenderung: { fuerPersonen: ['fremd'] }, meldung: /gehört nicht/ },
    { name: 'zu lange Beschreibung', aenderung: { beschreibung: 'x'.repeat(101) }, meldung: /lang/ },
  ];
  for (const { name, aenderung, meldung } of ungueltig) {
    test(`abgelehnt: ${name}`, async () => {
      const { db, kasse, reise, anna } = await kasseMitReise();
      const entwurf = { reiseId: reise.id, art: /** @type {const} */ ('ausgabe'), datum: '2026-12-20', beschreibung: '', betrag: 100, bezahltVon: anna, fuerPersonen: [anna], ...aenderung };
      await assert.rejects(kasse.buchungSpeichern(entwurf), (f) => f instanceof KassenFehler && meldung.test(f.message));
      assert.equal(db.daten.buchungen.size, 0);
    });
  }
});

describe('Ausgabe ohne Betrag als Platzhalter (10h)', () => {
  test('0 € lässt sich speichern, zählt als fehlender Betrag und verschiebt keinen Saldo', async () => {
    const { kasse, reise, anna, ben, carla } = await kasseMitReise();
    const entwurf = { reiseId: reise.id, art: /** @type {const} */ ('ausgabe'), datum: '2026-12-20', beschreibung: 'Tauchkurs', betrag: 0, bezahltVon: ben, fuerPersonen: [anna, ben, carla] };
    assert.equal(kasse.ausgabenOhneBetrag(reise.id), 0);
    const platzhalter = await kasse.buchungSpeichern(entwurf);
    const fremd = await kasse.buchungSpeichern({ ...entwurf, beschreibung: 'Boot', waehrung: 'THB', kurs: '36.608' });
    assert.deepEqual([platzhalter.betrag, platzhalter.betragBasis, fremd.betrag, fremd.betragBasis], [0, 0, 0, 0]);
    assert.equal(kasse.ausgabenOhneBetrag(reise.id), 2);
    const { summe, salden, ueberweisungen } = kasse.abrechnung(reise.id);
    assert.deepEqual([summe, [...salden.values()], ueberweisungen], [0, [0, 0, 0], []]);
    assert.equal(kasse.reiseStatus(reise.id), 'laeuft', 'mit fehlendem Betrag ist nichts ausgeglichen');

    await kasse.buchungSpeichern({ ...entwurf, betrag: 9000 }, platzhalter.id);
    assert.equal(kasse.ausgabenOhneBetrag(reise.id), 1);
    assert.equal(kasse.abrechnung(reise.id).salden.get(ben), 6000);
    await kasse.buchungLoeschen(fremd.id);
    assert.equal(kasse.ausgabenOhneBetrag(reise.id), 0);
  });

  test('Auswertung, Suche und Kategorien prüfen kommen mit einer Reise nur aus Platzhaltern zurecht', async () => {
    const { kasse, reise, anna } = await kasseMitReise();
    await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', beschreibung: 'Hotel', betrag: 0, bezahltVon: anna, fuerPersonen: [anna] });
    const { anzahl, summe, proTag, kategorien } = kasse.auswertung(reise.id);
    assert.deepEqual([anzahl, summe, proTag], [1, 0, 0]);
    assert.deepEqual(kategorien.map((k) => [k.id, k.summe, k.prozent]), [['unterkunft', 0, 0]]);
    assert.equal(kasse.buchungenSuchen(reise.id, 'hotel').length, 1);
    assert.equal(kasse.kategorienOffen(reise.id).length, 1);
  });

  test('ein anderes Gerät übernimmt Platzhalter und den nachgetragenen Betrag', async () => {
    const { kasse, umgebung, reise, anna, ben } = await kasseMitReise();
    const entwurf = { reiseId: reise.id, art: /** @type {const} */ ('ausgabe'), datum: '2026-12-20', beschreibung: 'Tauchkurs', betrag: 0, bezahltVon: ben, fuerPersonen: [anna, ben] };
    const platzhalter = await kasse.buchungSpeichern(entwurf);
    const anderes = await kasseLaden(speicherImArbeitsspeicher(), testUmgebung('2026-12-20T10:00:00.000Z', 'anderes'));
    assert.deepEqual((await anderes.standUebernehmen(kasse.standErstellen().text)).hinweise, []);
    assert.equal(anderes.ausgabenOhneBetrag(reise.id), 1);
    umgebung.weiter(1000);
    await kasse.buchungSpeichern({ ...entwurf, betrag: 500 }, platzhalter.id);
    await anderes.standUebernehmen(kasse.standErstellen().text);
    assert.equal(anderes.ausgabenOhneBetrag(reise.id), 0);
    assert.equal(anderes.abrechnung(reise.id).summe, 500);
  });
});

describe('Zahlungen', () => {
  test('Zahlung an genau eine andere Person', async () => {
    const { kasse, reise, anna, ben } = await kasseMitReise();
    const z = await kasse.buchungSpeichern({ reiseId: reise.id, art: 'zahlung', datum: '2026-12-20', beschreibung: '', betrag: 500, bezahltVon: ben, fuerPersonen: [anna] });
    assert.equal(z.art, 'zahlung');
    await assert.rejects(
      kasse.buchungSpeichern({ reiseId: reise.id, art: 'zahlung', datum: '2026-12-20', beschreibung: '', betrag: 500, bezahltVon: ben, fuerPersonen: [ben] }),
      /an sich selbst/,
    );
    await assert.rejects(
      kasse.buchungSpeichern({ reiseId: reise.id, art: 'zahlung', datum: '2026-12-20', beschreibung: '', betrag: 500, bezahltVon: ben, fuerPersonen: [anna, ben] }),
      /genau eine/,
    );
  });
});

describe('Vorbelegung', () => {
  test('heute, alle Personen und zuerst „ich bin“, dann der zuletzt Zahlende', async () => {
    const { db, kasse, reise, anna, ben, carla } = await kasseMitReise();
    const jetzt = new Date(2026, 11, 20, 12, 0);
    assert.deepEqual(kasse.vorbelegung(reise.id, jetzt), { bezahltVon: anna, vonKonto: false, fuerPersonen: [anna, ben, carla], datum: '2026-12-20', zeit: '12:00', waehrung: 'EUR' });
    await kasse.ichBinSetzen(reise.id, carla);
    assert.equal(kasse.vorbelegung(reise.id, jetzt).bezahltVon, carla);
    await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', beschreibung: '', betrag: 100, bezahltVon: ben, fuerPersonen: [anna] });
    assert.equal(kasse.vorbelegung(reise.id, jetzt).bezahltVon, ben);
    assert.equal((await kasseLaden(db, testUmgebung())).vorbelegung(reise.id, jetzt).bezahltVon, ben);
  });

  test('eine Zahlung ändert den zuletzt Zahlenden nicht', async () => {
    const { kasse, reise, anna, ben } = await kasseMitReise();
    await kasse.buchungSpeichern({ reiseId: reise.id, art: 'zahlung', datum: '2026-12-20', beschreibung: '', betrag: 100, bezahltVon: ben, fuerPersonen: [anna] });
    assert.equal(kasse.vorbelegung(reise.id, new Date(2026, 11, 20)).bezahltVon, anna);
  });
});
