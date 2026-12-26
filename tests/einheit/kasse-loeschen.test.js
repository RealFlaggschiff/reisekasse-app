// @ts-check
/** Löschen entfernt den Inhalt wirklich (R8): im Speicher, in der Sicherung und beim Abgleich. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { KassenFehler, kasseLaden } from '../../app/js/kasse.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

let geraete = 0;

/** @param {string} [start] */
async function geraet(start) {
  const db = speicherImArbeitsspeicher();
  const umgebung = testUmgebung(start, `l${++geraete}`);
  return { db, umgebung, kasse: await kasseLaden(db, umgebung) };
}
/** @typedef {Awaited<ReturnType<typeof geraet>>} Geraet */

/**
 * @param {Geraet} g
 * @param {import('../../app/js/eintraege.js').Reise} reise
 * @param {string} beschreibung
 */
const ausgabe = ({ kasse }, reise, beschreibung) =>
  kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-19', beschreibung, betrag: 4711, bezahltVon: reise.personenIds[0] ?? '', fuerPersonen: reise.personenIds });

/** Zwei Reisen: Anna ist in beiden, Zacharias nur in „Probelauf“. */
async function mitZweiReisen() {
  const g = await geraet();
  const rom = await g.kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }] });
  g.umgebung.weiter(1000);
  const probe = await g.kasse.reiseAnlegen({ name: 'Probelauf', basiswaehrung: 'EUR', personen: [{ id: rom.personenIds[0] ?? '' }, { name: 'Zacharias' }] });
  await ausgabe(g, rom, 'Hotel');
  const geheim = await ausgabe(g, probe, 'Geheimnis');
  const irrtum = await ausgabe(g, probe, 'Irrtum');
  await g.kasse.buchungLoeschen(irrtum.id);
  await g.kasse.ichBinSetzen(probe.id, probe.personenIds[1] ?? '');
  return { ...g, rom, probe, geheim };
}

/** Alles, was im Speicher des Geräts steht, als Text. @param {Geraet} g */
const gespeichert = ({ db }) => JSON.stringify(Object.values(db.daten).map((s) => [...s.values()]));

/** @param {Geraet} von @param {Geraet} nach */
const abgleichen = (von, nach) => nach.kasse.standUebernehmen(von.kasse.standErstellen().text);

/** Weiter auf beiden Geräten. @param {...Geraet} alle */
const spaeter = (...alle) => alle.forEach((g) => g.umgebung.weiter(60_000));

/** @param {RegExp} text */
const kassenFehler = (text) => (/** @type {unknown} */ f) => f instanceof KassenFehler && text.test(f.message);

describe('Reise löschen', () => {
  test('Name, Ausgaben und Personen, die nur dort vorkommen, sind weg; die andere Reise bleibt ganz', async () => {
    const g = await mitZweiReisen();
    const { kasse, rom, probe, geheim } = g;
    await kasse.reisenLoeschen([probe.id]);

    assert.deepEqual(kasse.reisen().map((r) => r.name), ['Rom']);
    assert.equal(kasse.aktiveReise()?.id, rom.id);
    assert.throws(() => kasse.reise(probe.id), kassenFehler(/gibt es nicht mehr/));
    assert.throws(() => kasse.buchung(geheim.id), kassenFehler(/gibt es nicht mehr/));
    for (const text of [gespeichert(g), kasse.sicherungErstellen().text, kasse.standErstellen().text]) {
      assert.doesNotMatch(text, /Probelauf|Geheimnis|Irrtum|Zacharias/);
      assert.match(text, /Rom.*|Hotel/);
    }
    assert.deepEqual([...g.db.daten.personen?.values() ?? []].map((p) => 'name' in p && p.name).sort(), ['Anna', 'Ben']);
    assert.equal(g.db.daten.buchungen?.size, 1, 'von den Ausgaben bleibt nicht einmal eine Markierung');
    assert.deepEqual(kasse.einstellungen.ichBin, {});
    assert.deepEqual(kasse.einstellungen.zuletztZahler, { [rom.id]: rom.personenIds[0] });

    const neu = await kasseLaden(g.db, g.umgebung);
    assert.deepEqual(neu.reisen().map((r) => r.name), ['Rom']);
    assert.equal(neu.buchungenDerReise(rom.id).length, 1);
    assert.deepEqual(neu.hinweise, []);
  });

  test('mehrere auf einmal, auch eine abgeschlossene; danach ist nichts mehr da', async () => {
    const g = await mitZweiReisen();
    await g.kasse.reiseAbschliessen(g.rom.id);
    await g.kasse.reisenLoeschen([g.rom.id, g.probe.id]);
    assert.deepEqual(g.kasse.reisen(), []);
    assert.equal(g.kasse.aktiveReise(), undefined);
    assert.equal(g.db.daten.personen?.size, 0);
    assert.doesNotMatch(gespeichert(g), /Rom|Hotel|Anna|Ben/);
  });

  test('gibt es eine der Reisen nicht mehr, wird keine gelöscht', async () => {
    const g = await mitZweiReisen();
    await assert.rejects(g.kasse.reisenLoeschen([g.rom.id, 'unbekannt']), kassenFehler(/gibt es nicht mehr/));
    assert.equal(g.kasse.reisen().length, 2);
  });
});

describe('Ausgabe löschen', () => {
  test('der Inhalt ist sofort aus dem Speicher, „Rückgängig“ geht trotzdem, solange die App offen ist', async () => {
    const g = await mitZweiReisen();
    await g.kasse.buchungLoeschen(g.geheim.id);
    assert.doesNotMatch(gespeichert(g), /Geheimnis|Irrtum/);
    assert.doesNotMatch(g.kasse.standErstellen().text, /Geheimnis|4711.*Geheimnis/);

    const nachNeustart = await kasseLaden(g.db, g.umgebung);
    await assert.rejects(nachNeustart.buchungWiederherstellen(g.geheim.id), kassenFehler(/gibt es nicht mehr/));

    const zurueck = await g.kasse.buchungWiederherstellen(g.geheim.id);
    assert.equal(zurueck.beschreibung, 'Geheimnis');
    assert.equal(zurueck.betrag, 4711);
  });

  test('gelöscht geht der Inhalt auch auf dem anderen Gerät weg, zurückgeholt ist er dort wieder da', async () => {
    const a = await mitZweiReisen();
    const b = await geraet();
    await abgleichen(a, b);
    spaeter(a, b);
    await a.kasse.buchungLoeschen(a.geheim.id);
    await abgleichen(a, b);
    assert.doesNotMatch(gespeichert(b), /Geheimnis/);
    await a.kasse.buchungWiederherstellen(a.geheim.id);
    await abgleichen(a, b);
    assert.equal(b.kasse.buchung(a.geheim.id).beschreibung, 'Geheimnis');
  });
});

describe('Aufräumen beim Start', () => {
  /** Speicher, wie ihn Version 1.1.0 hinterlassen hat: gelöscht heißt dort nur markiert. */
  async function alterSpeicher() {
    const g = await mitZweiReisen();
    const reise = { ...g.probe, deleted: true };
    const ausgeblendet = { ...g.kasse.buchungenDerReise(g.rom.id)[0], id: 'alt', beschreibung: 'Altlast', deleted: true };
    await g.db.schreibe('reisen', reise);
    await g.db.schreibe('buchungen', ausgeblendet);
    return g;
  }

  test('was frühere Versionen nur ausgeblendet haben, wird entfernt', async () => {
    const g = await alterSpeicher();
    const kasse = await kasseLaden(g.db, g.umgebung);
    assert.doesNotMatch(gespeichert(g), /Probelauf|Geheimnis|Altlast|Zacharias/);
    assert.deepEqual(kasse.reisen().map((r) => r.name), ['Rom']);
    assert.equal(/** @type {any} */ (g.db.daten.buchungen?.get('alt')).deleted, true, 'die Markierung bleibt für den Abgleich');
  });

  test('beim zweiten Start gibt es nichts mehr zu schreiben', async () => {
    const g = await alterSpeicher();
    await kasseLaden(g.db, g.umgebung);
    g.db.schreibeMehrere = async () => assert.fail('schreibt noch einmal');
    g.db.schreibe = async () => assert.fail('schreibt noch einmal');
    await kasseLaden(g.db, g.umgebung);
  });

  test('mit beschädigten Einträgen bleiben alle Personen: Sie könnten dazugehören', async () => {
    const g = await alterSpeicher();
    await g.db.schreibe('reisen', { id: 'kaputt', personenIds: g.probe.personenIds });
    const kasse = await kasseLaden(g.db, g.umgebung);
    assert.equal(kasse.personen.size, 3);
    assert.ok(g.db.daten.reisen?.has('kaputt'));
  });

  test('lässt sich nicht schreiben, startet die App trotzdem und sagt es', async () => {
    const g = await alterSpeicher();
    g.db.schreibeMehrere = async () => {
      throw new Error('Speicher voll');
    };
    const kasse = await kasseLaden(g.db, g.umgebung);
    assert.deepEqual(kasse.reisen().map((r) => r.name), ['Rom']);
    assert.match(kasse.hinweise.join(), /nicht aufräumen.*Speicher voll/);
  });
});

describe('Löschen und Abgleich', () => {
  async function zweiGeraete() {
    const a = await mitZweiReisen();
    const b = await geraet();
    await abgleichen(a, b);
    spaeter(a, b);
    return { a, b, probe: a.probe, rom: a.rom };
  }

  /** Beide Geräte tauschen sich aus, bis sich nichts mehr ändert. @param {Geraet} a @param {Geraet} b */
  async function ausgleichen(a, b) {
    for (let i = 0; i < 3; i++) {
      await abgleichen(a, b);
      await abgleichen(b, a);
    }
    assert.equal(a.kasse.standErstellen().inhalt, b.kasse.standErstellen().inhalt, 'beide haben denselben Stand');
    const vorher = a.kasse.standErstellen().inhalt;
    spaeter(a, b);
    await abgleichen(b, a);
    assert.equal(a.kasse.standErstellen().inhalt, vorher, 'es kommt keine neue Fassung mehr dazu');
  }

  test('auf dem anderen Gerät verschwindet die Reise mit allem Inhalt, die Auswahl springt auf eine vorhandene', async () => {
    const { a, b, probe, rom } = await zweiGeraete();
    await b.kasse.reiseWaehlen(probe.id);
    await a.kasse.reisenLoeschen([probe.id]);
    await abgleichen(a, b);
    assert.doesNotMatch(gespeichert(b), /Probelauf|Geheimnis|Zacharias/);
    assert.equal(b.kasse.aktiveReise()?.id, rom.id);
    await ausgleichen(a, b);
  });

  /** @type {Record<string, (b: Geraet, probe: import('../../app/js/eintraege.js').Reise) => Promise<unknown>>} */
  const danach = {
    'eine Ausgabe erfasst': (b, probe) => ausgabe(b, probe, 'Nachzügler'),
    'die Reise umbenannt': (b, probe) => b.kasse.reiseAendern(probe.id, { name: 'Umbenannt' }),
    'eine Person hinzugefügt': (b, probe) => b.kasse.personHinzufuegen(probe.id, 'Yolanda'),
  };
  for (const [name, aendern] of Object.entries(danach)) {
    for (const zuerst of ['a', 'b']) {
      test(`Löschen gewinnt, auch wenn das andere Gerät später ${name} hat (${zuerst} gleicht zuerst ab)`, async () => {
        const { a, b, probe } = await zweiGeraete();
        await a.kasse.reisenLoeschen([probe.id]);
        spaeter(a, b);
        spaeter(b);
        await aendern(b, probe);
        await (zuerst === 'a' ? abgleichen(b, a) : abgleichen(a, b));
        await ausgleichen(a, b);
        for (const g of [a, b]) {
          assert.deepEqual(g.kasse.reisen().map((r) => r.name), ['Rom']);
          assert.doesNotMatch(gespeichert(g), /Probelauf|Geheimnis|Nachzügler|Umbenannt|Yolanda|Zacharias/);
        }
      });
    }
  }

  test('beide löschen dieselbe Reise', async () => {
    const { a, b, probe } = await zweiGeraete();
    await a.kasse.reisenLoeschen([probe.id]);
    spaeter(b);
    await b.kasse.reisenLoeschen([probe.id]);
    await ausgleichen(a, b);
    assert.equal(a.kasse.reisen().length, 1);
  });

  test('eine Person bleibt, wenn sie auf dem anderen Gerät inzwischen in einer neuen Reise ist', async () => {
    const { a, b, probe } = await zweiGeraete();
    const zacharias = probe.personenIds[1] ?? '';
    const neu = await b.kasse.reiseAnlegen({ name: 'Oslo', basiswaehrung: 'EUR', personen: [{ id: zacharias }] });
    await a.kasse.reisenLoeschen([probe.id]);
    await ausgleichen(a, b);
    for (const { kasse } of [a, b]) assert.deepEqual(kasse.personenDerReise(kasse.reise(neu.id)).map((p) => p.name), ['Zacharias']);
  });

  test('ein Gerät mit Version 1.1.0 bringt den Inhalt nicht zurück', async () => {
    const { a, b, probe } = await zweiGeraete();
    const alt = JSON.parse(b.kasse.standErstellen().text);
    await a.kasse.reisenLoeschen([probe.id]);
    // 1.1.0 übernimmt die Markierung, ergänzt sie um die Personen der älteren Fassung und behält alle Ausgaben.
    const marke = JSON.parse(a.kasse.standErstellen().text).reisen.find((/** @type {any} */ r) => r.id === probe.id);
    alt.reisen = alt.reisen.map((/** @type {any} */ r) => (r.id === probe.id ? { ...marke, personenIds: probe.personenIds, updatedAt: '2027-01-01T00:00:00.000Z' } : r));
    await a.kasse.standUebernehmen(JSON.stringify(alt));
    assert.doesNotMatch(gespeichert(a), /Probelauf|Geheimnis|Zacharias/);
    assert.equal(gespeichert(a).includes(probe.personenIds[1] ?? ''), false);
  });
});

describe('Personen einer Reise, die gerade gelöscht wird', () => {
  /** Gerät mit „Rom“ (Anna, Ben) und der Stand eines anderen, das „Rom“ gelöscht hat. */
  async function romWirdGeloescht() {
    const a = await geraet();
    const b = await geraet('2026-12-20T11:00:00.000Z');
    const rom = await a.kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }] });
    await b.kasse.standUebernehmen(a.kasse.standErstellen().text);
    await b.kasse.reisenLoeschen([rom.id]);
    return { a, ben: rom.personenIds[1] ?? '', stand: b.kasse.standErstellen().text };
  }
  /** Lässt den Abgleich beginnen, während die Kasse zum ersten Mal schreibt. @param {Geraet} g @param {string} stand */
  function abgleichBeimSchreiben({ db, kasse }, stand) {
    const echt = db.schreibeMehrere;
    const einzeln = db.schreibe;
    /** @type {Promise<unknown> | null} */
    let lauf = null;
    const beginnen = async () => {
      lauf ??= kasse.standUebernehmen(stand);
      await new Promise((fertig) => setTimeout(fertig, 5));
    };
    db.schreibeMehrere = async (...angaben) => {
      await echt(...angaben);
      await beginnen();
    };
    db.schreibe = async (...angaben) => {
      await einzeln(...angaben);
      await beginnen();
    };
    return async () => {
      assert.ok(lauf, 'der Abgleich lief');
      await lauf;
    };
  }

  test('neue Reise mit einer Person, die inzwischen entfernt ist: Sie wird mit ihrem Namen neu angelegt', async () => {
    const { a, ben, stand } = await romWirdGeloescht();
    await a.kasse.standUebernehmen(stand);
    const wien = await a.kasse.reiseAnlegen({ name: 'Wien', basiswaehrung: 'EUR', personen: [{ id: ben, name: 'Ben' }, { name: 'Carla' }] });
    assert.deepEqual(a.kasse.personenDerReise(wien).map((p) => p.name), ['Ben', 'Carla']);
    await assert.rejects(a.kasse.reiseAnlegen({ name: 'Oslo', basiswaehrung: 'EUR', personen: [{ id: 'fremd' }] }), KassenFehler);
  });

  test('der Abgleich entfernt niemanden aus einer Reise, die gerade gespeichert wird', async () => {
    const { a, ben, stand } = await romWirdGeloescht();
    const fertig = abgleichBeimSchreiben(a, stand);
    const wien = await a.kasse.reiseAnlegen({ name: 'Wien', basiswaehrung: 'EUR', personen: [{ id: ben, name: 'Ben' }, { name: 'Carla' }] });
    await fertig();
    const neu = await kasseLaden(a.db, a.umgebung);
    for (const kasse of [a.kasse, neu]) assert.deepEqual(kasse.personenDerReise(kasse.reise(wien.id)).map((p) => p.name), ['Ben', 'Carla']);
    assert.deepEqual(neu.reisen().map((r) => r.name), ['Wien']);
  });

  test('ebenso beim Übernehmen einer Person in eine andere Reise', async () => {
    const { a, ben, stand } = await romWirdGeloescht();
    const wien = await a.kasse.reiseAnlegen({ name: 'Wien', basiswaehrung: 'EUR', personen: [{ name: 'Carla' }] });
    const fertig = abgleichBeimSchreiben(a, stand);
    await a.kasse.personUebernehmen(wien.id, ben);
    await fertig();
    const neu = await kasseLaden(a.db, a.umgebung);
    for (const kasse of [a.kasse, neu]) assert.deepEqual(kasse.personenDerReise(kasse.reise(wien.id)).map((p) => p.name), ['Carla', 'Ben']);
  });

  test('ein Fehler beim Speichern hält spätere Änderungen nicht auf', async () => {
    const { a, ben } = await romWirdGeloescht();
    await assert.rejects(a.kasse.reiseAnlegen({ name: '', basiswaehrung: 'EUR', personen: [{ id: ben, name: 'Ben' }] }), KassenFehler);
    const wien = await a.kasse.reiseAnlegen({ name: 'Wien', basiswaehrung: 'EUR', personen: [{ id: ben, name: 'Ben' }] });
    assert.deepEqual(wien.personenIds, [ben]);
  });
});

describe('Löschen und Sicherung', () => {
  test('eine ältere Sicherung holt die Reise nicht zurück, und die Übersicht sagt es vorher', async () => {
    const g = await mitZweiReisen();
    const { text } = g.kasse.sicherungErstellen();
    await g.kasse.reisenLoeschen([g.probe.id]);
    const { sicherung, uebersicht } = g.kasse.sicherungPruefen(text);
    assert.deepEqual(uebersicht.reisen, [
      { name: 'Probelauf', buchungen: 1, geloescht: true },
      { name: 'Rom', buchungen: 1, geloescht: false },
    ]);
    assert.equal(uebersicht.neu + uebersicht.aktualisiert, 0);
    await g.kasse.sicherungUebernehmen(sicherung);
    assert.deepEqual(g.kasse.reisen().map((r) => r.name), ['Rom']);
    assert.doesNotMatch(gespeichert(g), /Probelauf|Geheimnis|Zacharias/);
  });

  test('eine Person, die nicht mehr zur Reise gehört, zählt in einer älteren Sicherung nicht als neu', async () => {
    const { db, umgebung, kasse } = await geraet();
    const rom = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }] });
    const { text } = kasse.sicherungErstellen();
    umgebung.weiter(1000);
    await kasse.personEntfernen(rom.id, rom.personenIds[1] ?? '');
    const neu = await kasseLaden(db, umgebung);
    const { sicherung, uebersicht } = neu.sicherungPruefen(text);
    assert.deepEqual([uebersicht.neu, uebersicht.aktualisiert], [0, 0]);
    const ergebnis = await neu.sicherungUebernehmen(sicherung);
    assert.deepEqual([ergebnis.neu, ergebnis.aktualisiert], [0, 0]);
    assert.deepEqual([...neu.personen.values()].map((p) => p.name), ['Anna']);
  });

  test('auf einem Gerät, das vom Löschen nichts weiß, kommt alles aus der Sicherung an', async () => {
    const g = await mitZweiReisen();
    const { text } = g.kasse.sicherungErstellen();
    const frisch = await geraet();
    const { sicherung } = frisch.kasse.sicherungPruefen(text);
    await frisch.kasse.sicherungUebernehmen(sicherung);
    assert.deepEqual(frisch.kasse.reisen().map((r) => r.name), ['Probelauf', 'Rom']);
    assert.equal(frisch.kasse.buchung(g.geheim.id).beschreibung, 'Geheimnis');
    assert.equal(frisch.kasse.personen.size, 3);
  });
});
