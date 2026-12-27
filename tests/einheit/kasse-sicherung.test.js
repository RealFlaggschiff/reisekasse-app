// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { KassenFehler, kasseLaden } from '../../app/js/kasse.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

let geraete = 0;

/**
 * Ein Gerät mit eigener Kennung, eigenem Speicher und eigenen IDs (wie echte UUIDs nie gleich).
 * @param {string} [start]
 */
async function geraet(start) {
  const db = speicherImArbeitsspeicher();
  const umgebung = testUmgebung(start, `g${++geraete}`);
  const kasse = await kasseLaden(db, umgebung);
  return { db, umgebung, kasse };
}

/** Gerät mit zwei Reisen, Ausgaben, einer Zahlung und einer gelöschten Ausgabe. */
async function geraetMitDaten() {
  const g = await geraet();
  const { kasse, umgebung } = g;
  const alpen = await kasse.reiseAnlegen({ name: 'Alpen', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }] });
  const [anna, ben] = alpen.personenIds;
  assert.ok(anna && ben);
  umgebung.weiter(1000);
  const lissabon = await kasse.reiseAnlegen({ name: 'Lissabon', basiswaehrung: 'EUR', personen: [{ id: anna }, { name: 'Carla' }] });
  /** @param {Partial<import('../../app/js/kasse.js').Entwurf>} felder */
  const ausgabe = (felder) =>
    kasse.buchungSpeichern({ reiseId: alpen.id, art: 'ausgabe', datum: '2026-12-19', beschreibung: 'Hütte', betrag: 5000, bezahltVon: anna, fuerPersonen: [anna, ben], ...felder });
  const huette = await ausgabe({});
  const skipass = await ausgabe({ beschreibung: 'Skipass', betrag: 9000, bezahltVon: ben });
  await ausgabe({ art: 'zahlung', beschreibung: '', betrag: 2000, bezahltVon: ben, fuerPersonen: [anna] });
  const weg = await ausgabe({ beschreibung: 'Irrtum' });
  await kasse.buchungLoeschen(weg.id);
  await kasse.ichBinSetzen(alpen.id, anna);
  return { ...g, alpen, lissabon, anna, ben, huette, skipass, weg };
}

/** @param {RegExp} meldung */
const kassenFehler = (meldung) => (/** @type {unknown} */ f) => f instanceof KassenFehler && meldung.test(f.message);

describe('Sicherung speichern', () => {
  test('liefert Dateiname und Text mit allen Reisen, Personen und Buchungen, auch gelöschten', async () => {
    const { kasse, alpen, lissabon } = await geraetMitDaten();
    const { dateiname, text } = kasse.sicherungErstellen();
    assert.equal(dateiname, 'reisekasse-sicherung-2026-12-20.json');
    const s = JSON.parse(text);
    assert.equal(s.format, 'reisekasse-sicherung');
    assert.deepEqual(s.reisen.map((/** @type {any} */ r) => r.id).sort(), [alpen.id, lissabon.id].sort());
    assert.equal(s.personen.length, 3);
    assert.equal(s.buchungen.length, 4);
    assert.equal(s.buchungen.filter((/** @type {any} */ b) => b.deleted).length, 1);
  });

  test('Geräte-Einstellungen wie „Ich bin“ und die aktive Reise bleiben draußen', async () => {
    const { kasse } = await geraetMitDaten();
    const { text } = kasse.sicherungErstellen();
    for (const feld of ['"geraetId"', '"schluessel"', '"aktiveReiseId"']) assert.equal(text.includes(feld), false, feld);
    assert.equal(text.includes('ichBin'), false);
    assert.equal(text.includes('zuletzt'), false);
  });
});

describe('Sicherung prüfen', () => {
  test('zeigt Zeitpunkt, Reisen mit Anzahl Buchungen und was neu ist, ohne etwas zu speichern', async () => {
    const quelle = await geraetMitDaten();
    const { text } = quelle.kasse.sicherungErstellen();
    const ziel = await geraet('2026-12-22T08:00:00.000Z');
    const { uebersicht } = ziel.kasse.sicherungPruefen(text);
    assert.equal(uebersicht.erstellt, '2026-12-20T10:00:01.000Z');
    assert.deepEqual(uebersicht.reisen, [
      { name: 'Lissabon', buchungen: 0, geloescht: false },
      { name: 'Alpen', buchungen: 3, geloescht: false },
    ]);
    assert.deepEqual([uebersicht.neu, uebersicht.aktualisiert, uebersicht.vorhanden], [9, 0, 0]);
    assert.equal(ziel.db.daten.reisen?.size, 0);
    assert.equal(ziel.kasse.reisen().length, 0);
  });

  test('eine kaputte Datei gibt eine verständliche Meldung', async () => {
    const { kasse } = await geraet();
    assert.throws(() => kasse.sicherungPruefen('kein json'), kassenFehler(/keine Sicherung der Reisekasse/));
    assert.throws(() => kasse.sicherungPruefen('{"format":"reisekasse-sicherung","version":7,"erstellt":"2026-12-20T10:00:00.000Z"}'), kassenFehler(/neueren Fassung/));
  });
});

describe('Sicherung übernehmen', () => {
  test('auf einem leeren Gerät ist danach alles da, auch nach dem Neuladen', async () => {
    const quelle = await geraetMitDaten();
    const { text } = quelle.kasse.sicherungErstellen();
    const ziel = await geraet('2026-12-22T08:00:00.000Z');
    const { sicherung } = ziel.kasse.sicherungPruefen(text);
    const ergebnis = await ziel.kasse.sicherungUebernehmen(sicherung);
    assert.deepEqual([ergebnis.neu, ergebnis.aktualisiert, ergebnis.vorhanden], [9, 0, 0]);

    for (const kasse of [ziel.kasse, await kasseLaden(ziel.db, ziel.umgebung)]) {
      assert.deepEqual(kasse.reisen().map((r) => r.name), ['Lissabon', 'Alpen']);
      assert.equal(kasse.buchungenDerReise(quelle.alpen.id).length, 3);
      assert.deepEqual(kasse.abrechnung(quelle.alpen.id), quelle.kasse.abrechnung(quelle.alpen.id));
      assert.equal(kasse.aktiveReise()?.name, 'Lissabon');
    }
  });

  test('Einträge behalten Kennung, Zeiten und Gerät der Sicherung', async () => {
    const quelle = await geraetMitDaten();
    const ziel = await geraet('2026-12-22T08:00:00.000Z');
    await ziel.kasse.sicherungUebernehmen(ziel.kasse.sicherungPruefen(quelle.kasse.sicherungErstellen().text).sicherung);
    assert.deepEqual(ziel.kasse.buchung(quelle.huette.id), quelle.kasse.buchung(quelle.huette.id));
    assert.deepEqual(ziel.db.daten.buchungen?.get(quelle.weg.id), quelle.db.daten.buchungen?.get(quelle.weg.id));
  });

  test('„Ich bin“ und andere Einstellungen dieses Geräts bleiben unverändert', async () => {
    const quelle = await geraetMitDaten();
    const ziel = await geraet('2026-12-22T08:00:00.000Z');
    const vorher = structuredClone(ziel.kasse.einstellungen);
    await ziel.kasse.sicherungUebernehmen(ziel.kasse.sicherungPruefen(quelle.kasse.sicherungErstellen().text).sicherung);
    assert.deepEqual(ziel.kasse.einstellungen, vorher);
    assert.equal(ziel.kasse.ichBin(quelle.alpen.id), undefined);
  });

  test('dieselbe Sicherung zweimal: beim zweiten Mal ist alles schon vorhanden', async () => {
    const quelle = await geraetMitDaten();
    const { text } = quelle.kasse.sicherungErstellen();
    const ziel = await geraet('2026-12-22T08:00:00.000Z');
    await ziel.kasse.sicherungUebernehmen(ziel.kasse.sicherungPruefen(text).sicherung);
    const zweite = ziel.kasse.sicherungPruefen(text);
    assert.deepEqual([zweite.uebersicht.neu, zweite.uebersicht.aktualisiert, zweite.uebersicht.vorhanden], [0, 0, 9]);
    const ergebnis = await ziel.kasse.sicherungUebernehmen(zweite.sicherung);
    assert.deepEqual([ergebnis.neu, ergebnis.aktualisiert], [0, 0]);
    assert.equal(ziel.kasse.buchungenDerReise(quelle.alpen.id).length, 3);
  });

  test('eine ältere Sicherung überschreibt keine neueren Änderungen auf dem Gerät', async () => {
    const g = await geraetMitDaten();
    const alt = g.kasse.sicherungErstellen().text;
    g.umgebung.weiter(60_000);
    const geaendert = await g.kasse.buchungSpeichern({ ...g.huette, beschreibung: 'Hütte Edelweiß' }, g.huette.id);
    await g.kasse.buchungLoeschen(g.skipass.id);
    const geloeschtVorher = g.kasse.buchungenDerReise(g.alpen.id).length;

    const { uebersicht, sicherung } = g.kasse.sicherungPruefen(alt);
    assert.deepEqual([uebersicht.neu, uebersicht.aktualisiert, uebersicht.vorhanden], [0, 0, 9]);
    await g.kasse.sicherungUebernehmen(sicherung);
    assert.equal(g.kasse.buchung(g.huette.id)?.beschreibung, geaendert.beschreibung);
    assert.equal(g.kasse.buchungenDerReise(g.alpen.id).length, geloeschtVorher);
  });

  test('eine neuere Sicherung ersetzt ältere Fassungen, auch Löschungen; Einträge nur auf dem Gerät bleiben', async () => {
    const quelle = await geraetMitDaten();
    const ziel = await geraet('2026-12-22T08:00:00.000Z');
    await ziel.kasse.sicherungUebernehmen(ziel.kasse.sicherungPruefen(quelle.kasse.sicherungErstellen().text).sicherung);
    const eigene = await ziel.kasse.reiseAnlegen({ name: 'Nur hier', basiswaehrung: 'CHF', personen: [{ name: 'Dora' }] });

    quelle.umgebung.weiter(5 * 86_400_000);
    await quelle.kasse.reiseAendern(quelle.alpen.id, { name: 'Alpen 2027' });
    await quelle.kasse.buchungLoeschen(quelle.huette.id);
    const { uebersicht, sicherung } = ziel.kasse.sicherungPruefen(quelle.kasse.sicherungErstellen().text);
    assert.deepEqual([uebersicht.neu, uebersicht.aktualisiert, uebersicht.vorhanden], [0, 2, 7]);
    const ergebnis = await ziel.kasse.sicherungUebernehmen(sicherung);
    assert.equal(ergebnis.aktualisiert, 2);

    assert.deepEqual(ziel.kasse.reisen().map((r) => r.name).sort(), ['Alpen 2027', 'Lissabon', 'Nur hier']);
    assert.equal(ziel.kasse.buchungenDerReise(quelle.alpen.id).length, 2);
    assert.equal(ziel.kasse.reise(eigene.id).name, 'Nur hier');
  });

  test('Reisen aus der Sicherung, die dort gelöscht sind, stehen nicht in der Übersicht', async () => {
    const quelle = await geraetMitDaten();
    const { text } = quelle.kasse.sicherungErstellen();
    const s = JSON.parse(text);
    s.reisen[0].deleted = true;
    const ziel = await geraet('2026-12-22T08:00:00.000Z');
    const { uebersicht } = ziel.kasse.sicherungPruefen(JSON.stringify(s));
    assert.equal(uebersicht.reisen.length, 1);
  });

  test('alles wird in einem Schritt gespeichert', async () => {
    const quelle = await geraetMitDaten();
    const ziel = await geraet('2026-12-22T08:00:00.000Z');
    let schritte = 0;
    const mehrere = ziel.db.schreibeNeuere.bind(ziel.db);
    ziel.db.schreibeNeuere = async (eintraege) => {
      schritte++;
      await mehrere(eintraege);
    };
    await ziel.kasse.sicherungUebernehmen(ziel.kasse.sicherungPruefen(quelle.kasse.sicherungErstellen().text).sicherung);
    assert.equal(schritte, 1);
  });

  test('schlägt das Speichern fehl, bleibt der Stand im Arbeitsspeicher unverändert', async () => {
    const quelle = await geraetMitDaten();
    const ziel = await geraet('2026-12-22T08:00:00.000Z');
    ziel.db.schreibeNeuere = async () => {
      throw new Error('Speicher voll');
    };
    const { sicherung } = ziel.kasse.sicherungPruefen(quelle.kasse.sicherungErstellen().text);
    await assert.rejects(ziel.kasse.sicherungUebernehmen(sicherung), /Speicher voll/);
    assert.equal(ziel.kasse.reisen().length, 0);
  });
});

/**
 * Sichert auf einem Gerät und liest die Sicherung auf einem anderen ein.
 * @param {{ kasse: import('../../app/js/kasse.js').Kasse }} von
 * @param {{ kasse: import('../../app/js/kasse.js').Kasse }} nach
 */
async function uebertragen(von, nach) {
  const { sicherung, uebersicht } = nach.kasse.sicherungPruefen(von.kasse.sicherungErstellen().text);
  await nach.kasse.sicherungUebernehmen(sicherung);
  return uebersicht;
}

describe('Sicherung von einem zweiten Gerät: der Stand bleibt stimmig', () => {
  test('eine neuere Reise ohne die neue Person bekommt die Person dazu, statt die Abrechnung zu zerstören', async () => {
    const a = await geraetMitDaten();
    const b = await geraet('2026-12-22T08:00:00.000Z');
    await uebertragen(a, b);

    a.umgebung.weiter(1000);
    const carla = await a.kasse.personHinzufuegen(a.alpen.id, 'Carla');
    await a.kasse.buchungSpeichern({ reiseId: a.alpen.id, art: 'ausgabe', datum: '2026-12-20', beschreibung: 'Fondue', betrag: 3000, bezahltVon: carla.id, fuerPersonen: [a.anna, carla.id] });
    await b.kasse.reiseAendern(a.alpen.id, { name: 'Alpen 2027' });

    const uebersicht = await uebertragen(a, b);
    assert.ok(uebersicht.aktualisiert >= 1);
    const reise = b.kasse.reise(a.alpen.id);
    assert.equal(reise.name, 'Alpen 2027');
    assert.deepEqual(reise.personenIds, [a.anna, a.ben, carla.id]);
    const { salden } = b.kasse.abrechnung(a.alpen.id);
    assert.equal(salden.get(carla.id), 1500);
    // Auch nach dem Neuladen.
    assert.deepEqual((await kasseLaden(b.db, b.umgebung)).reise(a.alpen.id).personenIds, [a.anna, a.ben, carla.id]);
  });

  test('andere Basiswährung und Ausgaben auf beiden Seiten: abgelehnt, nichts übernommen', async () => {
    const a = await geraet();
    const reise = await a.kasse.reiseAnlegen({ name: 'Zürich', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] });
    const b = await geraet('2026-12-22T08:00:00.000Z');
    await uebertragen(a, b);
    const anna = reise.personenIds[0] ?? '';
    await b.kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-21', beschreibung: 'Zug', betrag: 5000, bezahltVon: anna, fuerPersonen: [anna] });
    a.umgebung.weiter(5 * 86_400_000);
    await a.kasse.reiseAendern(reise.id, { basiswaehrung: 'CHF' });

    assert.throws(() => b.kasse.sicherungPruefen(a.kasse.sicherungErstellen().text), kassenFehler(/Zürich.*Basiswährung/));
    assert.equal(b.kasse.reise(reise.id).basiswaehrung, 'EUR');
  });

  test('andere Basiswährung, aber nur eine Seite hat Ausgaben: wird übernommen', async () => {
    const a = await geraet();
    const reise = await a.kasse.reiseAnlegen({ name: 'Zürich', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] });
    const b = await geraet('2026-12-22T08:00:00.000Z');
    await uebertragen(a, b);
    const anna = reise.personenIds[0] ?? '';
    a.umgebung.weiter(5 * 86_400_000);
    await a.kasse.reiseAendern(reise.id, { basiswaehrung: 'CHF' });
    await a.kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-21', beschreibung: 'Zug', betrag: 5000, bezahltVon: anna, fuerPersonen: [anna] });

    await uebertragen(a, b);
    assert.equal(b.kasse.reise(reise.id).basiswaehrung, 'CHF');
    assert.equal(b.kasse.abrechnung(reise.id).summe, 5000);
  });

  test('Ausgaben, die sich nicht abrechnen lassen, machen die Sicherung ungültig', async () => {
    const a = await geraetMitDaten();
    const text = a.kasse.sicherungErstellen().text;
    /** @type {[string, (b: any) => void][]} */
    const kaputt = [
      ['für niemanden', (b) => { b.fuerPersonen = []; }],
      ['Person doppelt', (b) => { b.fuerPersonen = [b.bezahltVon, b.bezahltVon]; }],
      ['nur umgerechnet null', (b) => { b.betragBasis = 0; }],
      ['null, aber umgerechnet mehr', (b) => { b.betrag = 0; }],
      ['Zahlung über null', (b) => { b.art = 'zahlung'; b.fuerPersonen = b.fuerPersonen.filter((/** @type {string} */ p) => p !== b.bezahltVon).slice(0, 1); b.betrag = 0; b.betragBasis = 0; }],
      ['negativer Betrag', (b) => { b.betrag = -100; }],
      ['unbekannte Person', (b) => { b.bezahltVon = 'gibt-es-nicht'; }],
    ];
    for (const [fall, aendern] of kaputt) {
      const s = JSON.parse(text);
      const huette = s.buchungen.find((/** @type {any} */ b) => b.id === a.huette.id);
      aendern(huette);
      const ziel = await geraet('2026-12-22T08:00:00.000Z');
      assert.throws(() => ziel.kasse.sicherungPruefen(JSON.stringify(s)), kassenFehler(/beschädigt.*Alpen.*nichts übernommen/), fall);
      await assert.rejects(ziel.kasse.sicherungUebernehmen(/** @type {any} */ (s)), kassenFehler(/beschädigt/), fall);
      assert.equal(ziel.db.daten.reisen?.size, 0, fall);
    }
  });

  test('eine gelöschte kaputte Ausgabe stört nicht', async () => {
    const a = await geraetMitDaten();
    const s = JSON.parse(a.kasse.sicherungErstellen().text);
    const weg = s.buchungen.find((/** @type {any} */ b) => b.id === a.weg.id);
    weg.fuerPersonen = [];
    const ziel = await geraet('2026-12-22T08:00:00.000Z');
    assert.doesNotThrow(() => ziel.kasse.sicherungPruefen(JSON.stringify(s)));
  });
});

describe('Übernehmen, während man die App benutzt', () => {
  test('wer genau dann speichert, behält seine neuere Fassung, im Speicher und nach dem Neustart', async () => {
    const { kasse, db, umgebung, huette } = await geraetMitDaten();
    const alt = kasse.sicherungPruefen(kasse.sicherungErstellen().text).sicherung;
    const fremd = { ...alt, buchungen: alt.buchungen.map((b) => (b.id === huette.id ? { ...b, beschreibung: 'Fremd', updatedAt: '2026-12-20T10:30:00.000Z' } : b)) };
    umgebung.weiter(3_600_000);
    await Promise.all([kasse.buchungSpeichern({ ...huette, beschreibung: 'Meine' }, huette.id), kasse.sicherungUebernehmen(fremd)]);
    const neu = await kasseLaden(db, umgebung);
    for (const k of [kasse, neu]) assert.equal(k.buchungenDerReise(huette.reiseId).find((b) => b.id === huette.id)?.beschreibung, 'Meine');
  });
});
