// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { KassenFehler, kasseLaden } from '../../app/js/kasse.js';
import { istReise } from '../../app/js/eintraege.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

/** @param {RegExp} text */
const kassenFehler = (text) => (/** @type {unknown} */ f) => f instanceof KassenFehler && text.test(f.message);

/** Reise „Rom“ mit Anna, Ben und einer Ausgabe von Anna für beide. */
async function romMitAusgabe() {
  const db = speicherImArbeitsspeicher();
  const umgebung = testUmgebung();
  const kasse = await kasseLaden(db, umgebung);
  const reise = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }] });
  const [anna = '', ben = ''] = reise.personenIds;
  const hotel = await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-19', beschreibung: 'Hotel', betrag: 3000, bezahltVon: anna, fuerPersonen: [anna, ben] });
  return { db, umgebung, kasse, reise, anna, ben, hotel };
}

describe('Status einer Reise', () => {
  test('ohne Ausgaben läuft sie, auch wenn alle Salden 0 sind', async () => {
    const kasse = await kasseLaden(speicherImArbeitsspeicher(), testUmgebung());
    const reise = await kasse.reiseAnlegen({ name: 'Leer', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] });
    assert.equal(kasse.reiseStatus(reise.id), 'laeuft');
  });

  test('mit offenen Salden läuft sie, nach dem Ausgleich ist sie ausgeglichen', async () => {
    const { kasse, reise } = await romMitAusgabe();
    assert.equal(kasse.reiseStatus(reise.id), 'laeuft');
    for (const u of kasse.abrechnung(reise.id).ueberweisungen) await kasse.ausgleichErfassen(reise.id, u, new Date(2026, 11, 20, 18, 0));
    assert.equal(kasse.reiseStatus(reise.id), 'ausgeglichen');
    assert.equal(kasse.reiseKurzinfo(reise.id).status, 'ausgeglichen');
  });

  test('eine Ausgabe nur für den Zahler selbst ist sofort ausgeglichen', async () => {
    const { kasse, reise, anna } = await romMitAusgabe();
    await kasse.buchungLoeschen(kasse.buchungenDerReise(reise.id)[0]?.id ?? '');
    await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-19', beschreibung: 'Eis', betrag: 300, bezahltVon: anna, fuerPersonen: [anna] });
    assert.equal(kasse.reiseStatus(reise.id), 'ausgeglichen');
  });

  test('abgeschlossen geht vor ausgeglichen und vor offenen Salden', async () => {
    const { kasse, reise } = await romMitAusgabe();
    await kasse.reiseAbschliessen(reise.id);
    assert.equal(kasse.reiseStatus(reise.id), 'abgeschlossen');
    assert.equal(kasse.reiseKurzinfo(reise.id).status, 'abgeschlossen');
  });
});

describe('Reise abschließen und wieder öffnen', () => {
  test('der Abschluss gehört zur Reise, mit Zeitpunkt, und bleibt nach dem Neuladen', async () => {
    const { db, umgebung, kasse, reise } = await romMitAusgabe();
    umgebung.weiter(60_000);
    await kasse.reiseAbschliessen(reise.id);
    const neu = kasse.reise(reise.id);
    assert.equal(neu.abgeschlossen, '2026-12-20T10:01:00.000Z');
    assert.equal(neu.updatedAt, '2026-12-20T10:01:00.000Z', 'eine neue Fassung, damit der Abgleich sie weitergibt');
    assert.ok(istReise(neu));
    const geladen = await kasseLaden(db, umgebung);
    assert.equal(geladen.reiseStatus(reise.id), 'abgeschlossen');
  });

  test('zweimal abschließen ändert den Zeitpunkt nicht', async () => {
    const { umgebung, kasse, reise } = await romMitAusgabe();
    await kasse.reiseAbschliessen(reise.id);
    const erste = kasse.reise(reise.id);
    umgebung.weiter(60_000);
    await kasse.reiseAbschliessen(reise.id);
    assert.equal(kasse.reise(reise.id), erste);
  });

  test('wieder öffnen hebt den Abschluss auf, danach lässt sich wieder buchen', async () => {
    const { db, umgebung, kasse, reise, anna } = await romMitAusgabe();
    await kasse.reiseAbschliessen(reise.id);
    umgebung.weiter(60_000);
    await kasse.reiseWiederOeffnen(reise.id);
    const offen = kasse.reise(reise.id);
    assert.equal('abgeschlossen' in offen, false);
    assert.equal(offen.updatedAt, '2026-12-20T10:01:00.000Z');
    assert.ok(istReise(offen));
    assert.equal(kasse.reiseStatus(reise.id), 'laeuft');
    await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', beschreibung: 'Pizza', betrag: 1000, bezahltVon: anna, fuerPersonen: [anna] });
    assert.equal((await kasseLaden(db, umgebung)).reiseStatus(reise.id), 'laeuft');
  });

  test('eine offene Reise wieder öffnen ändert nichts', async () => {
    const { kasse, reise } = await romMitAusgabe();
    const vorher = kasse.reise(reise.id);
    await kasse.reiseWiederOeffnen(reise.id);
    assert.equal(kasse.reise(reise.id), vorher);
  });

  test('eine gelöschte oder unbekannte Reise: verständliche Meldung', async () => {
    const { kasse } = await romMitAusgabe();
    await assert.rejects(kasse.reiseAbschliessen('gibt-es-nicht'), kassenFehler(/gibt es nicht mehr/));
    await assert.rejects(kasse.reiseWiederOeffnen('gibt-es-nicht'), kassenFehler(/gibt es nicht mehr/));
  });
});

describe('Eine abgeschlossene Reise lässt sich nicht ändern', () => {
  test('Buchen, Bearbeiten, Löschen, Ausgleich, Reise, Währungen und Personen: abgelehnt, nichts gespeichert', async () => {
    const { db, kasse, reise, anna, ben, hotel } = await romMitAusgabe();
    const fremde = await kasse.reiseAnlegen({ name: 'Paris', basiswaehrung: 'EUR', personen: [{ name: 'Carla' }] });
    await kasse.reiseWaehlen(reise.id);
    await kasse.reiseAbschliessen(reise.id);
    const reiseVorher = kasse.reise(reise.id);
    const buchungenVorher = [...(db.daten.buchungen?.values() ?? [])];
    const carla = fremde.personenIds[0] ?? '';

    /** @type {[string, () => Promise<unknown>][]} */
    const versuche = [
      ['neue Ausgabe', () => kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', beschreibung: 'Pizza', betrag: 1000, bezahltVon: anna, fuerPersonen: [anna] })],
      ['Ausgabe bearbeiten', () => kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-19', beschreibung: 'Hotel', betrag: 4000, bezahltVon: anna, fuerPersonen: [anna, ben] }, hotel.id)],
      ['Ausgabe löschen', () => kasse.buchungLoeschen(hotel.id)],
      ['Ausgleich erfassen', () => kasse.ausgleichErfassen(reise.id, { von: ben, an: anna, betrag: 1500 }, new Date(2026, 11, 20))],
      ['umbenennen', () => kasse.reiseAendern(reise.id, { name: 'Rom 2026' })],
      ['Währung hinzufügen', () => kasse.waehrungHinzufuegen(reise.id, 'CHF')],
      ['Kurs setzen', () => kasse.waehrungKursSetzen(reise.id, 'CHF', '0.95')],
      ['Währung entfernen', () => kasse.waehrungEntfernen(reise.id, 'CHF')],
      ['Person hinzufügen', () => kasse.personHinzufuegen(reise.id, 'Dora')],
      ['Person übernehmen', () => kasse.personUebernehmen(reise.id, carla)],
      ['Person entfernen', () => kasse.personEntfernen(reise.id, ben)],
    ];
    for (const [was, versuch] of versuche) {
      await assert.rejects(versuch(), kassenFehler(/^„Rom“ ist abgeschlossen\. Zum Ändern zuerst wieder öffnen\.$/), was);
    }
    assert.equal(kasse.reise(reise.id), reiseVorher);
    assert.deepEqual([...(db.daten.buchungen?.values() ?? [])], buchungenVorher);
    assert.equal(kasse.buchungenDerReise(reise.id).length, 1);
  });

  test('Ansehen, Teilen und „Ich bin“ gehen weiter, andere Reisen bleiben änderbar', async () => {
    const { kasse, reise, anna } = await romMitAusgabe();
    const paris = await kasse.reiseAnlegen({ name: 'Paris', basiswaehrung: 'EUR', personen: [{ name: 'Carla' }] });
    await kasse.reiseAbschliessen(reise.id);

    assert.equal(kasse.abrechnung(reise.id).summe, 3000);
    assert.equal(kasse.auswertung(reise.id).summe, 3000);
    assert.equal(kasse.saldoNachvollziehen(reise.id, anna).saldo, 1500);
    await kasse.ichBinSetzen(reise.id, anna);
    assert.equal(kasse.ichBin(reise.id)?.id, anna);
    await kasse.reiseWaehlen(reise.id);
    assert.equal(kasse.aktiveReise()?.id, reise.id);

    await kasse.reiseAendern(paris.id, { name: 'Paris 2027' });
    assert.equal(kasse.reise(paris.id).name, 'Paris 2027');
  });

  test('eine Person umbenennen geht, auch wenn sie in einer abgeschlossenen Reise ist', async () => {
    const { kasse, reise, anna } = await romMitAusgabe();
    await kasse.reiseAbschliessen(reise.id);
    await kasse.personUmbenennen(anna, 'Anne');
    assert.equal(kasse.personen.get(anna)?.name, 'Anne');
  });
});

describe('Abschluss in Sicherungen', () => {
  test('ein ungültiger Zeitpunkt macht die Reise ungültig', () => {
    const reise = { id: 'r', createdAt: '2026-12-20T10:00:00.000Z', updatedAt: '2026-12-20T10:00:00.000Z', deviceId: 'g', deleted: false, name: 'Rom', basiswaehrung: 'EUR', personenIds: [] };
    assert.ok(istReise(reise));
    assert.ok(istReise({ ...reise, abgeschlossen: '2026-12-21T09:00:00.000Z' }));
    for (const falsch of ['', 'gestern', '2026-12-21', 1, null, true]) assert.equal(istReise({ ...reise, abgeschlossen: falsch }), false, String(falsch));
  });

  test('Abschluss und Wiederöffnen kommen über eine Sicherung auf ein anderes Gerät', async () => {
    const a = await romMitAusgabe();
    const b = await kasseLaden(speicherImArbeitsspeicher(), testUmgebung('2026-12-20T10:00:00.000Z', 'b'));
    await a.kasse.reiseAbschliessen(a.reise.id);
    const s1 = b.sicherungPruefen(a.kasse.sicherungErstellen().text);
    await b.sicherungUebernehmen(s1.sicherung);
    assert.equal(b.reiseStatus(a.reise.id), 'abgeschlossen');

    a.umgebung.weiter(60_000);
    await a.kasse.reiseWiederOeffnen(a.reise.id);
    const s2 = b.sicherungPruefen(a.kasse.sicherungErstellen().text);
    assert.equal(s2.uebersicht.aktualisiert, 1);
    await b.sicherungUebernehmen(s2.sicherung);
    assert.equal(b.reiseStatus(a.reise.id), 'laeuft');
  });
});
