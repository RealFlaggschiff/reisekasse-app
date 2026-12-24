// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { abrechnungsText } from '../../app/js/abrechnung.js';
import { ausgleichMitKonto, saldenBerechnen, saldoZerlegen } from '../../app/js/berechnung.js';
import { istBuchung, istReise } from '../../app/js/eintraege.js';
import { kasseLaden } from '../../app/js/kasse.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

const REISE = { id: 'r1', personenIds: ['mia', 'jonas', 'lena'] };
const PAAR = ['mia', 'jonas'];

/**
 * @param {number} nummer
 * @param {Partial<import('../../app/js/berechnung.js').Buchung>} felder
 * @returns {import('../../app/js/berechnung.js').Buchung}
 */
const buchung = (nummer, felder) => ({
  id: `b${String(nummer).padStart(4, '0')}`,
  createdAt: `2026-12-24T10:00:00.${String(nummer).padStart(4, '0')}Z`,
  reiseId: 'r1',
  art: 'ausgabe',
  betragBasis: 0,
  bezahltVon: 'mia',
  fuerPersonen: REISE.personenIds,
  deleted: false,
  ...felder,
});
/** @param {import('../../app/js/berechnung.js').Buchung[]} buchungen */
const salden = (buchungen) => Object.fromEntries(saldenBerechnen(REISE, buchungen));

describe('Gemeinsames Konto: Rechnung (9a)', () => {
  test('zählt für die Inhaber zu gleichen Teilen und ist kein Teilnehmer', () => {
    assert.deepEqual(salden([buchung(1, { betragBasis: 9000, konto: PAAR })]), { mia: 1500, jonas: 1500, lena: -3000 });
  });

  test('Restcent: für die Inhaber selbst bezahlt geht es immer genau auf', () => {
    for (const betragBasis of [1, 1001, 999]) {
      assert.deepEqual(salden([buchung(1, { betragBasis, konto: PAAR, fuerPersonen: PAAR })]), { mia: 0, jonas: 0, lena: 0 }, String(betragBasis));
    }
  });

  test('Restcents sammeln sich auch nach vielen Zahlungen bei niemandem', () => {
    const viele = Array.from({ length: 101 }, (_, i) => buchung(i, { betragBasis: 101, konto: PAAR, fuerPersonen: ['lena'] }));
    const s = salden(viele);
    assert.equal(s.lena, -10201);
    assert.equal((s.mia ?? 0) + (s.jonas ?? 0), 10201);
    assert.equal(Math.abs((s.mia ?? 0) - (s.jonas ?? 0)), 1);
  });

  test('ohne Konto ändert sich an den Restcents nichts', () => {
    assert.deepEqual(salden([buchung(1, { betragBasis: 1000 }), buchung(2, { betragBasis: 1000 })]), { mia: 1333, jonas: -667, lena: -666 });
  });

  test('Zahlungen: vom Konto an andere, an das Konto und an einen Inhaber', () => {
    assert.deepEqual(salden([buchung(1, { art: 'zahlung', betragBasis: 100, konto: PAAR, fuerPersonen: ['lena'] })]), { mia: 50, jonas: 50, lena: -100 });
    assert.deepEqual(salden([buchung(1, { art: 'zahlung', betragBasis: 100, bezahltVon: 'lena', fuerPersonen: PAAR })]), { mia: -50, jonas: -50, lena: 100 });
    assert.deepEqual(salden([buchung(1, { art: 'zahlung', betragBasis: 6000, konto: PAAR, fuerPersonen: ['mia'] })]), { mia: -3000, jonas: 3000, lena: 0 });
  });

  test('hat eine ältere Fassung der App den Zahler geändert, gilt der neue Zahler', () => {
    assert.deepEqual(salden([buchung(1, { betragBasis: 900, bezahltVon: 'lena', konto: PAAR })]), { mia: -300, jonas: -300, lena: 600 });
    assert.deepEqual(salden([buchung(1, { betragBasis: 900, bezahltVon: 'jonas', konto: PAAR })]), { mia: -300, jonas: 600, lena: -300 }, 'auch wenn er Inhaber ist');
  });

  test('der nachgerechnete Saldo stimmt und zeigt den eigenen Teil', () => {
    const liste = [
      buchung(1, { betragBasis: 9001, konto: PAAR }),
      buchung(2, { betragBasis: 777, bezahltVon: 'lena' }),
      buchung(3, { art: 'zahlung', betragBasis: 501, konto: PAAR, fuerPersonen: ['lena'] }),
      buchung(4, { art: 'zahlung', betragBasis: 333, bezahltVon: 'lena', fuerPersonen: PAAR }),
    ];
    const s = saldenBerechnen(REISE, liste);
    for (const p of REISE.personenIds) assert.equal(saldoZerlegen(REISE, liste, p).saldo, s.get(p), p);
    assert.ok([4500, 4501].includes(saldoZerlegen(REISE, liste, 'jonas').summeBezahlt));
  });
});

describe('Gemeinsames Konto: Ausgleich (9a)', () => {
  const offen = [
    buchung(1, { betragBasis: 30000, bezahltVon: 'lena' }),
    buchung(2, { betragBasis: 10500, bezahltVon: 'mia' }),
    buchung(3, { betragBasis: 4500, bezahltVon: 'jonas' }),
  ];

  test('eine Überweisung vom Konto, der Rest unter den Inhabern', () => {
    assert.deepEqual(ausgleichMitKonto(REISE, offen, PAAR), {
      ueberweisungen: [{ von: null, an: 'lena', betrag: 15000 }],
      innen: [{ von: 'jonas', an: 'mia', betrag: 3000 }],
    });
  });

  test('bekommen die Inhaber Geld, geht es an das Konto', () => {
    assert.deepEqual(ausgleichMitKonto(REISE, [buchung(1, { betragBasis: 9000, konto: PAAR })], PAAR), {
      ueberweisungen: [{ von: 'lena', an: null, betrag: 3000 }],
      innen: [],
    });
  });

  test('sind nur die Inhaber dabei, bleibt alles unter ihnen; quitt bleibt quitt', () => {
    const zuZweit = { id: 'r1', personenIds: PAAR };
    const liste = [buchung(1, { betragBasis: 6000, bezahltVon: 'mia', fuerPersonen: PAAR })];
    assert.deepEqual(ausgleichMitKonto(zuZweit, liste, PAAR), { ueberweisungen: [], innen: [{ von: 'jonas', an: 'mia', betrag: 3000 }] });
    assert.deepEqual(ausgleichMitKonto(REISE, [], PAAR), { ueberweisungen: [], innen: [] });
  });

  test('alles bezahlt: Danach sind alle quitt, bei vielen zufälligen Reisen', () => {
    let s = 7;
    const zufall = (/** @type {number} */ n) => ((s = (s * 1103515245 + 12345) % 2147483648), s % n);
    const reise = { id: 'r1', personenIds: ['a', 'b', 'c', 'd', 'e'] };
    for (let lauf = 0; lauf < 200; lauf++) {
      const inhaber = lauf % 2 === 0 ? ['b', 'd'] : ['a', 'c', 'e'];
      const liste = Array.from({ length: 6 }, (_, i) => {
        const vom = zufall(3) === 0;
        const fuer = reise.personenIds.filter(() => zufall(2) === 0);
        return buchung(i, { betragBasis: 1 + zufall(9999), bezahltVon: vom ? String(inhaber[0]) : String(reise.personenIds[zufall(5)]), ...(vom ? { konto: inhaber } : {}), fuerPersonen: fuer.length > 0 ? fuer : ['c'] });
      });
      const { ueberweisungen, innen } = ausgleichMitKonto(reise, liste, inhaber);
      const alle = [...ueberweisungen, ...innen].map((u, i) =>
        buchung(100 + i, {
          art: 'zahlung',
          betragBasis: u.betrag,
          bezahltVon: u.von ?? String(inhaber[0]),
          ...(u.von === null ? { konto: inhaber } : {}),
          fuerPersonen: u.an === null ? inhaber : [u.an],
        }),
      );
      assert.deepEqual([...saldenBerechnen(reise, [...liste, ...alle]).values()], [0, 0, 0, 0, 0], `Lauf ${lauf}`);
      assert.ok(innen.every((u) => inhaber.includes(u.von) && inhaber.includes(u.an)));
    }
  });
});

describe('Gemeinsames Konto in der Kasse (9a)', () => {
  /** @param {string[]} [namen] */
  async function neueReise(namen = ['Mia', 'Jonas', 'Lena']) {
    const db = speicherImArbeitsspeicher();
    const umgebung = testUmgebung();
    const kasse = await kasseLaden(db, umgebung);
    const reise = await kasse.reiseAnlegen({ name: 'See', basiswaehrung: 'EUR', personen: namen.map((name) => ({ name })) });
    const [mia = '', jonas = '', lena = ''] = reise.personenIds;
    /** @param {Partial<import('../../app/js/kasse.js').Entwurf>} f */
    const buchen = (f, /** @type {string} */ id = '') =>
      kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-24', beschreibung: 'Markt', betrag: 9000, bezahltVon: mia, fuerPersonen: reise.personenIds, ...f }, id || undefined);
    return { db, umgebung, kasse, reise, mia, jonas, lena, buchen };
  }

  test('zuerst keins; nach dem Einschalten bleibt es, auch nach dem Neuladen', async () => {
    const { db, umgebung, kasse, reise, mia, jonas } = await neueReise();
    assert.equal(kasse.konto(reise.id), null);
    await kasse.kontoSetzen(reise.id, { inhaber: [jonas, mia], ein: true });
    assert.deepEqual(kasse.konto(reise.id), { inhaber: [mia, jonas], ein: true }, 'in der Reihenfolge der Reise');
    assert.deepEqual((await kasseLaden(db, umgebung)).konto(reise.id), { inhaber: [mia, jonas], ein: true });
  });

  test('neue Reise: aus, aber die Inhaber sind bekannt; fehlt einer, gibt es keins', async () => {
    const { umgebung, kasse, reise, mia, jonas, lena } = await neueReise();
    await kasse.kontoSetzen(reise.id, { inhaber: [mia, jonas], ein: true });
    umgebung.weiter(1000);
    const mitAnderen = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ id: lena }, { id: jonas }, { id: mia }] });
    assert.deepEqual(kasse.konto(mitAnderen.id), { inhaber: [jonas, mia], ein: false });
    const ohneJonas = await kasse.reiseAnlegen({ name: 'Wien', basiswaehrung: 'EUR', personen: [{ id: mia }, { id: lena }] });
    assert.equal(kasse.konto(ohneJonas.id), null);
  });

  test('die neueste Reise entscheidet, wem das Konto gehört', async () => {
    const { umgebung, kasse, reise, mia, jonas, lena } = await neueReise();
    await kasse.kontoSetzen(reise.id, { inhaber: [mia, jonas], ein: true });
    umgebung.weiter(1000);
    const rom = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ id: mia }, { id: jonas }, { id: lena }] });
    await kasse.kontoSetzen(rom.id, { inhaber: [mia, lena], ein: false });
    umgebung.weiter(1000);
    const wien = await kasse.reiseAnlegen({ name: 'Wien', basiswaehrung: 'EUR', personen: [{ id: mia }, { id: jonas }, { id: lena }] });
    assert.deepEqual(kasse.konto(wien.id), { inhaber: [mia, lena], ein: false });
    assert.deepEqual(kasse.konto(reise.id), { inhaber: [mia, jonas], ein: true });
  });

  test('abgelehnt: ein Inhaber, doppelt, fremd, abgeschlossene Reise', async () => {
    const { kasse, reise, mia, jonas } = await neueReise();
    for (const inhaber of [[], [mia], [mia, mia], [mia, 'fremd']]) await assert.rejects(kasse.kontoSetzen(reise.id, { inhaber, ein: true }), /mindestens zwei/i, String(inhaber));
    await kasse.reiseAbschliessen(reise.id);
    await assert.rejects(kasse.kontoSetzen(reise.id, { inhaber: [mia, jonas], ein: true }), /abgeschlossen/);
  });

  test('Ausgabe vom Konto; ausgeschaltet geht es nicht', async () => {
    const { kasse, reise, mia, jonas, lena, buchen } = await neueReise();
    await assert.rejects(buchen({ vonKonto: true }), /gemeinsames Konto/);
    await kasse.kontoSetzen(reise.id, { inhaber: [mia, jonas], ein: true });
    const b = await buchen({ vonKonto: true, bezahltVon: lena });
    assert.deepEqual([b.konto, b.bezahltVon], [[mia, jonas], mia]);
    assert.deepEqual(Object.fromEntries(kasse.abrechnung(reise.id).salden), { [mia]: 1500, [jonas]: 1500, [lena]: -3000 });
    assert.equal(kasse.zahlerName(b), 'Gemeinsames Konto');
    assert.equal(kasse.vorbelegung(reise.id, new Date(2026, 11, 24)).vonKonto, true);
    assert.deepEqual(kasse.buchungenSuchen(reise.id, 'gemeinsames').map((x) => x.id), [b.id]);
    assert.deepEqual(kasse.buchungenSuchen(reise.id, 'jonas').map((x) => x.id), [b.id]);
  });

  test('andere Inhaber oder ausgeschaltet: frühere Ausgaben behalten ihre Inhaber, auch beim Bearbeiten', async () => {
    const { kasse, reise, mia, jonas, lena, buchen } = await neueReise();
    await kasse.kontoSetzen(reise.id, { inhaber: [mia, jonas], ein: true });
    const b = await buchen({ vonKonto: true });
    await kasse.kontoSetzen(reise.id, { inhaber: [mia, lena], ein: false });
    assert.equal(kasse.vorbelegung(reise.id, new Date(2026, 11, 24)).vonKonto, false);
    const bearbeitet = await buchen({ vonKonto: true, betrag: 6000 }, b.id);
    assert.deepEqual(bearbeitet.konto, [mia, jonas]);
    const privat = await buchen({ bezahltVon: lena }, b.id);
    assert.equal(privat.konto, undefined);
    assert.equal(kasse.zahlerName(privat), 'Lena');
    assert.equal(kasse.abrechnung(reise.id).salden.get(lena), 6000);
  });

  test('Ausgleich erfassen: vom Konto, an das Konto und unter den Inhabern', async () => {
    const { kasse, reise, mia, jonas, lena, buchen } = await neueReise();
    const jetzt = new Date(2026, 11, 24, 18, 0);
    assert.equal(kasse.kontoAusgleich(reise.id), null);
    await kasse.kontoSetzen(reise.id, { inhaber: [mia, jonas], ein: true });
    await buchen({ betrag: 30000, bezahltVon: lena });
    await buchen({ betrag: 10500, bezahltVon: mia });
    await buchen({ betrag: 4500, bezahltVon: jonas });
    await kasse.ausgleichErfassen(reise.id, { von: null, an: lena, betrag: 15000 }, jetzt);
    assert.deepEqual(Object.fromEntries(kasse.abrechnung(reise.id).salden), { [mia]: 3000, [jonas]: -3000, [lena]: 0 });
    // Vom Konto an Mia: Die Hälfte davon gehört ihr schon, deshalb das Doppelte.
    const doppelt = await kasse.ausgleichErfassen(reise.id, { von: null, an: mia, betrag: 6000 }, jetzt);
    assert.equal(kasse.reiseStatus(reise.id), 'ausgeglichen');
    assert.equal(kasse.zahlungText(doppelt, -3000), 'vom gemeinsamen Konto');
    await buchen({ vonKonto: true });
    const zurueck = await kasse.ausgleichErfassen(reise.id, { von: lena, an: null, betrag: 3000 }, jetzt);
    assert.equal(kasse.empfaengerName(zurueck), 'Gemeinsames Konto');
    assert.equal(kasse.zahlungText(zurueck, 3000), 'an das gemeinsame Konto');
    assert.deepEqual([...kasse.abrechnung(reise.id).salden.values()], [0, 0, 0]);
  });

  test('andere Inhaber, seit die Seite gezeichnet wurde: Meldung statt Buchung für die Falschen', async () => {
    const { kasse, reise, mia, jonas, lena, buchen } = await neueReise();
    const jetzt = new Date(2026, 11, 24, 18, 0);
    const gezeigt = [mia, jonas];
    await kasse.kontoSetzen(reise.id, { inhaber: gezeigt, ein: true });
    const b = await buchen({ vonKonto: true, kontoInhaber: gezeigt });
    for (const konto of [{ inhaber: [mia, lena], ein: true }, { inhaber: gezeigt, ein: false }]) {
      await kasse.kontoSetzen(reise.id, konto);
      const wechsel = /gemeinsame Konto wurde inzwischen geändert/;
      await assert.rejects(buchen({ vonKonto: true, kontoInhaber: gezeigt }), wechsel);
      await assert.rejects(kasse.ausgleichErfassen(reise.id, { von: lena, an: null, betrag: 3000 }, jetzt, gezeigt), wechsel);
      await assert.rejects(kasse.ausgleichErfassen(reise.id, { von: null, an: lena, betrag: 3000 }, jetzt, gezeigt), wechsel);
    }
    assert.equal(kasse.buchungenDerReise(reise.id).length, 1);
    await buchen({ kontoInhaber: gezeigt, bezahltVon: lena });
    await buchen({ vonKonto: true, kontoInhaber: gezeigt, betrag: 100 }, b.id);
  });

  test('Auswertung und Saldo nennen denselben Verbrauch, auch nach Zahlungen mit Restcent', async () => {
    const { umgebung, kasse, reise, mia, jonas, lena, buchen } = await neueReise();
    await kasse.kontoSetzen(reise.id, { inhaber: [mia, jonas], ein: true });
    await buchen({ art: 'zahlung', betrag: 101, bezahltVon: lena, fuerPersonen: [mia, jonas] });
    umgebung.weiter(1000);
    await buchen({ betrag: 101, bezahltVon: lena, fuerPersonen: [mia, jonas] });
    const { personen, summe } = kasse.auswertung(reise.id);
    assert.equal(summe, 101, 'Zahlungen zählen nicht als Ausgabe');
    for (const p of personen) assert.equal(p.summe, kasse.saldoNachvollziehen(reise.id, p.personId).summeVerbraucht);
  });

  test('Zahlung an mehrere geht nur an das Konto, und nicht vom Konto an das Konto', async () => {
    const { kasse, reise, mia, jonas, lena, buchen } = await neueReise();
    await kasse.kontoSetzen(reise.id, { inhaber: [mia, jonas], ein: true });
    await assert.rejects(buchen({ art: 'zahlung', bezahltVon: mia, fuerPersonen: [jonas, lena] }), /genau eine Person/);
    await assert.rejects(buchen({ art: 'zahlung', vonKonto: true, fuerPersonen: [mia, jonas] }), /sich selbst/);
    await buchen({ art: 'zahlung', bezahltVon: mia, fuerPersonen: [jonas, mia] });
  });

  test('ein Inhaber mit Ausgaben vom Konto lässt sich nicht entfernen; ohne Ausgaben verschwindet das Konto mit ihm', async () => {
    const { kasse, reise, mia, jonas, lena, buchen } = await neueReise();
    await kasse.kontoSetzen(reise.id, { inhaber: [mia, jonas], ein: true });
    const b = await buchen({ vonKonto: true, fuerPersonen: [lena] });
    await assert.rejects(kasse.personEntfernen(reise.id, jonas), /kommt in Ausgaben vor/);
    await kasse.buchungLoeschen(b.id);
    await kasse.personEntfernen(reise.id, jonas);
    assert.equal(kasse.konto(reise.id), null);
    await assert.rejects(kasse.buchungWiederherstellen(b.id), /Jonas gehört nicht mehr zur Reise/);
  });

  test('geteilter Text: Konto statt Name und auf Wunsch der Ausgleich über das Konto', async () => {
    const { kasse, reise, mia, jonas, lena, buchen } = await neueReise();
    await kasse.kontoSetzen(reise.id, { inhaber: [mia, jonas], ein: true });
    await buchen({ betrag: 30000, bezahltVon: lena, beschreibung: 'Haus' });
    await buchen({ betrag: 3000, vonKonto: true });
    const normal = (/** @type {string} */ t) => t.replace(/\u00a0/g, ' ');
    assert.match(normal(abrechnungsText(kasse, reise.id, 'kurz')), /Mia → Lena: 95,00 €\nJonas → Lena: 95,00 €/);
    const text = normal(abrechnungsText(kasse, reise.id, 'ausfuehrlich', true));
    assert.match(text, /So wird ausgeglichen\nGemeinsames Konto → Lena: 190,00 €\n/);
    assert.match(text, /Markt: 15,00 € \(Hälfte von 30,00 €, gemeinsames Konto\)/);
  });

  test('Prüfung gespeicherter Daten: mit und ohne Konto gültig, Unsinn nicht', async () => {
    const { kasse, reise, mia, jonas, buchen } = await neueReise();
    await kasse.kontoSetzen(reise.id, { inhaber: [mia, jonas], ein: true });
    const b = await buchen({ vonKonto: true });
    const r = kasse.reise(reise.id);
    assert.ok(istReise(r) && istReise(reise) && istBuchung(b));
    for (const konto of ['x', [1, 2], null]) assert.equal(istBuchung({ ...b, konto }), false);
    for (const konto of ['x', { inhaber: 'x', ein: true }, { inhaber: [mia], ein: 1 }, { inhaber: [mia, jonas], ein: true, geaendert: 'gestern' }, null]) assert.equal(istReise({ ...r, konto }), false);
  });

  test('Abgleich: Das Konto bleibt, auch wenn ein anderes Gerät die Reise danach ändert; Ausschalten gilt', async () => {
    const { umgebung, kasse, reise, mia, jonas } = await neueReise();
    const zweite = testUmgebung('2026-12-20T10:00:05.000Z', 'zweites');
    const anderes = await kasseLaden(speicherImArbeitsspeicher(), zweite);
    const stand = (/** @type {typeof kasse} */ k) => k.sicherungErstellen().text;
    await anderes.standUebernehmen(stand(kasse));
    umgebung.weiter(1000);
    await kasse.kontoSetzen(reise.id, { inhaber: [mia, jonas], ein: true });
    await anderes.reiseAendern(reise.id, { name: 'Bergsee' });
    await kasse.standUebernehmen(stand(anderes));
    assert.equal(kasse.reise(reise.id).name, 'Bergsee');
    assert.deepEqual(kasse.konto(reise.id), { inhaber: [mia, jonas], ein: true });
    zweite.weiter(10000);
    await anderes.standUebernehmen(stand(kasse));
    await anderes.kontoSetzen(reise.id, { inhaber: [mia, jonas], ein: false });
    await kasse.standUebernehmen(stand(anderes));
    assert.equal(kasse.konto(reise.id)?.ein, false);
  });

  test('Abgleich: Die zuletzt geänderte Einstellung gilt, auch wenn die Reise danach woanders geändert wurde', async () => {
    const { umgebung, kasse, reise, mia, jonas, lena } = await neueReise();
    const zweite = testUmgebung('2026-12-20T10:00:05.000Z', 'zweites');
    const anderes = await kasseLaden(speicherImArbeitsspeicher(), zweite);
    const beide = async () => {
      await kasse.standUebernehmen(anderes.standErstellen().text);
      await anderes.standUebernehmen(kasse.standErstellen().text);
      await kasse.standUebernehmen(anderes.standErstellen().text);
      assert.equal(kasse.standErstellen().inhalt, anderes.standErstellen().inhalt, 'beide sind auf demselben Stand');
    };
    await kasse.kontoSetzen(reise.id, { inhaber: [mia, jonas], ein: true });
    await beide();
    umgebung.weiter(60000);
    await kasse.kontoSetzen(reise.id, { inhaber: [mia, lena], ein: true });
    zweite.weiter(120000);
    await anderes.reiseAendern(reise.id, { name: 'Bergsee' });
    await beide();
    assert.equal(kasse.reise(reise.id).name, 'Bergsee');
    assert.deepEqual(kasse.konto(reise.id), { inhaber: [mia, lena], ein: true });

    umgebung.weiter(120000);
    await kasse.kontoSetzen(reise.id, { inhaber: [mia, lena], ein: false });
    zweite.weiter(120000);
    await anderes.personHinzufuegen(reise.id, 'Nora');
    await beide();
    assert.deepEqual(kasse.konto(reise.id), { inhaber: [mia, lena], ein: false });
    assert.equal(kasse.reise(reise.id).personenIds.length, 4);
  });

  test('Abgleich: Ein Konto mit einer entfernten Person gilt nur, wenn Ausgaben sie zurückbringen', async () => {
    for (const mitAusgabe of [false, true]) {
      const { umgebung, kasse, reise, mia, jonas, lena } = await neueReise();
      const zweite = testUmgebung('2026-12-20T10:00:05.000Z', 'zweites');
      const anderes = await kasseLaden(speicherImArbeitsspeicher(), zweite);
      await kasse.kontoSetzen(reise.id, { inhaber: [mia, jonas], ein: true });
      await anderes.standUebernehmen(kasse.standErstellen().text);
      zweite.weiter(60000);
      await anderes.kontoSetzen(reise.id, { inhaber: [mia, lena], ein: true });
      if (mitAusgabe) {
        await anderes.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', beschreibung: 'Markt', betrag: 900, bezahltVon: '', vonKonto: true, fuerPersonen: [mia, jonas] });
      }
      umgebung.weiter(120000);
      await kasse.personEntfernen(reise.id, lena);

      const [hier, dort] = [kasse.standErstellen().text, anderes.standErstellen().text];
      await kasse.standUebernehmen(dort);
      await anderes.standUebernehmen(hier);
      for (const k of [kasse, anderes]) {
        assert.equal(k.reise(reise.id).personenIds.includes(lena), mitAusgabe);
        assert.deepEqual(k.konto(reise.id), { inhaber: [mia, mitAusgabe ? lena : jonas], ein: true });
      }
    }
  });
});
