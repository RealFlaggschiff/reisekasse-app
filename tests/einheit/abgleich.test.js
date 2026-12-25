// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { abgleichLaden, abgleichProblem, AbgleichsFehler } from '../../app/js/abgleich.js';
import { mitAenderungsmeldung } from '../../app/js/datenbank.js';
import { kasseLaden } from '../../app/js/kasse.js';
import { VerschluesselungsFehler } from '../../app/js/verschluesselung.js';
import { falschesGithub, json, ZUGANG } from './falsches-github.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

const PASSPHRASE = 'vier bunte Käfer wandern';
const EINRICHTUNG = { ...ZUGANG, tokenBis: '', passphrase: PASSPHRASE };
/** @typedef {ReturnType<typeof falschesGithub>} Github */

let nummer = 0;

/**
 * Ein Handy mit eigenem Speicher, eigener Uhr und Wecker, der nur auf Zuruf klingelt.
 * @param {Github} github
 * @param {{ start?: string, einrichten?: boolean }} [wahl]
 */
async function handy(github, { start = '2026-12-20T10:00:00.000Z', einrichten = true } = {}) {
  const db = speicherImArbeitsspeicher();
  const umgebung = testUmgebung(start, `h${++nummer}`);
  /** @type {Map<string, CryptoKey>} */
  const schluessel = new Map();
  /** @type {{ tun: () => void, ms: number }[]} */
  const wecker = [];
  const h = {
    db,
    umgebung,
    schluessel,
    wecker,
    neues: 0,
    /** @type {Awaited<ReturnType<typeof kasseLaden>>} */ kasse: /** @type {any} */ (null),
    /** @type {Awaited<ReturnType<typeof abgleichLaden>>} */ abgleich: /** @type {any} */ (null),
    /** App (neu) starten: alles kommt aus dem Speicher. */
    async starten() {
      wecker.length = 0;
      h.kasse = await kasseLaden(
        mitAenderungsmeldung(db, () => h.abgleich?.aenderungMelden()),
        umgebung,
      );
      h.abgleich = await abgleichLaden({
        kasse: h.kasse,
        db,
        abrufen: github.abrufen,
        ablageOeffnen: async () => ({
          laden: async (salt) => schluessel.get(salt),
          ablegen: async (salt, s) => void schluessel.set(salt, s),
        }),
        jetzt: umgebung.jetzt,
        zufall: (anzahl) => webcrypto.getRandomValues(new Uint8Array(anzahl)),
        pause: async () => {},
        spaeter: (tun, ms) => {
          const eintrag = { tun, ms };
          wecker.push(eintrag);
          return () => void (wecker.includes(eintrag) && wecker.splice(wecker.indexOf(eintrag), 1));
        },
        beiNeuem: () => void h.neues++,
      });
    },
    /** Gleicht ab und erwartet, dass es klappt. */
    async ab() {
      await h.abgleich.abgleichen();
      assert.equal(h.abgleich.zustand().fehler, null);
      assert.deepEqual(h.abgleich.zustand().hinweise, []);
    },
    /** @param {string} beschreibung @param {number} [betrag] */
    async ausgabe(beschreibung, betrag = 1000) {
      const reise = h.kasse.aktiveReise();
      assert.ok(reise?.personenIds[0]);
      umgebung.weiter(1000);
      return h.kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-19', beschreibung, betrag, bezahltVon: reise.personenIds[0], fuerPersonen: reise.personenIds });
    },
    liste: () => {
      const reise = h.kasse.aktiveReise();
      return reise ? h.kasse.buchungenDerReise(reise.id).map((b) => b.beschreibung).sort() : null;
    },
    /** Eigene Datei auf GitHub. */
    datei: () => `geraet-${h.kasse.geraetId}.json`,
    /** Kompletter Stand, unabhängig von der Reihenfolge. */
    stand: () => h.kasse.standErstellen().inhalt,
  };
  await h.starten();
  if (einrichten) await h.abgleich.einrichten(EINRICHTUNG);
  return h;
}

/** Zwei Handys mit derselben Reise „Rom“ und einer Ausgabe, abgeglichen. */
async function zweiHandys() {
  const github = falschesGithub();
  const a = await handy(github);
  await a.kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }] });
  await a.ausgabe('Pizza');
  await a.ab();
  const b = await handy(github);
  await b.ab();
  return { github, a, b };
}

/** @param {RegExp} meldung */
const fehler = (meldung) => (/** @type {unknown} */ f) => f instanceof AbgleichsFehler && meldung.test(f.message);

describe('Einrichten', () => {
  test('das erste Gerät legt die Metadatei an, das zweite findet damit denselben Schlüssel und alle Reisen', async () => {
    const { github, a, b } = await zweiHandys();
    assert.deepEqual([...github.dateien.keys()].sort(), ['reisekasse.json', a.datei(), b.datei()].sort());
    assert.deepEqual(b.liste(), ['Pizza']);
    assert.equal(b.stand(), a.stand());
    assert.equal(b.neues, 1);
    assert.equal(b.abgleich.zustand().zuletzt, b.umgebung.jetzt().toISOString());
  });

  test('auf GitHub steht nichts Lesbares, und das Token geht nur in den Anfragekopf', async () => {
    const { github } = await zweiHandys();
    const alles = [...github.dateien].flat().join() + github.anfragen.map((x) => x.url + String(x.init.body ?? '')).join();
    const klartext = alles + [...alles.matchAll(/[A-Za-z0-9+/]{16,}={0,2}/g)].map((t) => Buffer.from(t[0], 'base64').toString('latin1')).join();
    // Als ganzes Wort: Die drei Buchstaben „Rom“ kommen in so viel Verschlüsseltem sonst ab und zu zufällig vor.
    for (const geheim of ['Rom', 'Pizza', 'Anna', 'Käfer', ZUGANG.token]) assert.doesNotMatch(klartext, new RegExp(`\\b${geheim}\\b`), geheim);
    for (const { init } of github.anfragen) assert.deepEqual([init.cache, init.credentials], ['no-store', 'omit']);
  });

  test('Passphrase und Schlüssel stehen nicht im Speicher der App, und das Token kommt nicht in die Sicherung', async () => {
    const { a } = await zweiHandys();
    const gespeichert = JSON.stringify([...(a.db.daten.einstellungen?.values() ?? [])]);
    assert.ok(!gespeichert.includes('Käfer'));
    assert.ok(!a.kasse.sicherungErstellen().text.includes(ZUGANG.token));
  });

  test('falsche Passphrase: Es wird nichts eingerichtet und nichts hochgeladen', async () => {
    const { github } = await zweiHandys();
    const c = await handy(github, { einrichten: false });
    const vorher = github.anzahl('PUT');
    await assert.rejects(c.abgleich.einrichten({ ...EINRICHTUNG, passphrase: 'vier bunte Käfer fliegen' }), (f) => f instanceof VerschluesselungsFehler && /falsch/.test(f.message));
    assert.equal(c.abgleich.zustand().eingerichtet, false);
    await c.abgleich.abgleichen();
    assert.equal(github.anzahl('PUT'), vorher);
  });

  test('ein öffentliches Repository wird abgelehnt', async () => {
    const github = falschesGithub();
    github.privat = false;
    const c = await handy(github, { einrichten: false });
    await assert.rejects(c.abgleich.einrichten(EINRICHTUNG), fehler(/öffentlich/));
    assert.equal(github.dateien.size, 0);
  });

  /** @type {[string, Partial<typeof EINRICHTUNG>, RegExp][]} */
  const eingaben = [
    ['Eigentümer mit Pfad', { eigentuemer: '../user' }, /Benutzername/],
    ['Repository mit Pfad', { repo: '..' }, /Repository/],
    ['Repository leer', { repo: ' ' }, /Repository/],
    ['Token leer', { token: '' }, /Token/],
    ['Token mit Umlaut', { token: 'schlüssel' }, /Token/],
    ['Datum gibt es nicht', { tokenBis: '2027-02-30' }, /Datum/],
    ['Datum vorbei', { tokenBis: '2026-12-19' }, /Vergangenheit/],
  ];
  for (const [name, felder, meldung] of eingaben) {
    test(`abgelehnt ohne Anfrage: ${name}`, async () => {
      const github = falschesGithub();
      const c = await handy(github, { einrichten: false });
      await assert.rejects(c.abgleich.einrichten({ ...EINRICHTUNG, ...felder }), fehler(meldung));
      assert.equal(github.anfragen.length, 0);
    });
  }

  test('zwei Geräte richten gleichzeitig ein: Beide enden mit derselben Metadatei', async () => {
    const github = falschesGithub();
    const a = await handy(github, { einrichten: false });
    const b = await handy(github, { einrichten: false });
    await Promise.all([a.abgleich.einrichten(EINRICHTUNG), b.abgleich.einrichten(EINRICHTUNG)]);
    await a.kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] });
    await a.ab();
    await b.ab();
    assert.equal(b.stand(), a.stand());
  });

  test('Daten ohne Metadatei: keine neue anlegen, sonst passten die Schlüssel nicht mehr zusammen', async () => {
    const { github, a } = await zweiHandys();
    github.dateien.delete('reisekasse.json');
    const c = await handy(github, { einrichten: false });
    await assert.rejects(c.abgleich.einrichten(EINRICHTUNG), fehler(/Metadatei fehlt/));
    await a.abgleich.abgleichen();
    assert.match(a.abgleich.zustand().fehler ?? '', /neu einrichten/);
    assert.ok(!github.dateien.has('reisekasse.json'));
  });
});

describe('Zusammenführen', () => {
  test('zwei Geräte offline geändert: Beide haben danach alles', async () => {
    const { a, b } = await zweiHandys();
    await a.ausgabe('Taxi');
    await b.ausgabe('Museum');
    await a.ab();
    await b.ab();
    await a.ab();
    assert.deepEqual(a.liste(), ['Museum', 'Pizza', 'Taxi']);
    assert.equal(b.stand(), a.stand());
  });

  test('drei Geräte, auch wenn eines nie gleichzeitig mit den anderen da ist', async () => {
    const { github, a, b } = await zweiHandys();
    const c = await handy(github);
    await c.ab();
    await a.ausgabe('Taxi');
    await b.ausgabe('Museum');
    await c.ausgabe('Eis');
    for (const h of [a, b, c, a, b]) await h.ab();
    assert.deepEqual(a.liste(), ['Eis', 'Museum', 'Pizza', 'Taxi']);
    assert.equal(b.stand(), a.stand());
    assert.equal(c.stand(), a.stand());
  });

  /** Personen und Währungen der gewählten Reise. @param {Awaited<ReturnType<typeof handy>>} h */
  const reiseVon = (h) => {
    const reise = h.kasse.aktiveReise();
    assert.ok(reise);
    return { id: reise.id, name: reise.name, personen: h.kasse.personenDerReise(reise).map((p) => p.name).sort(), waehrungen: h.kasse.reiseWaehrungen(reise.id) };
  };

  test('Person und fester Kurs bleiben, auch wenn ein anderes Gerät die Reise danach ändert', async () => {
    const { a, b } = await zweiHandys();
    const { id } = reiseVon(a);
    a.umgebung.weiter(10_000);
    b.umgebung.weiter(60_000);
    await a.kasse.personHinzufuegen(id, 'Carl');
    await a.kasse.waehrungKursSetzen(id, 'THB', '36.5');
    await b.kasse.reiseAendern(id, { name: 'Rom 2027' });
    await b.kasse.personHinzufuegen(id, 'Dora');
    for (const h of [a, b, a, b]) await h.ab();
    for (const h of [a, b]) {
      assert.deepEqual(reiseVon(h), { id, name: 'Rom 2027', personen: ['Anna', 'Ben', 'Carl', 'Dora'], waehrungen: [{ code: 'THB', kurs: '36.5' }] });
    }
    assert.equal(b.stand(), a.stand());
  });

  test('entfernte Personen und Währungen kommen durch ein Gerät mit altem Stand nicht zurück, außer man fügt sie wieder hinzu', async () => {
    const { github, a, b } = await zweiHandys();
    const { id } = reiseVon(a);
    const ben = a.kasse.personenDerReise(a.kasse.reise(id)).find((p) => p.name === 'Ben');
    const pizza = a.kasse.buchungenDerReise(id)[0];
    assert.ok(ben && pizza);
    // In einer zweiten Reise bleibt Ben bekannt; sonst verschwände er mit dem Entfernen ganz.
    await a.kasse.reiseAnlegen({ name: 'Wien', basiswaehrung: 'EUR', personen: [{ id: ben.id }] });
    await a.kasse.reiseWaehlen(id);
    await a.kasse.waehrungHinzufuegen(id, 'THB');
    await a.kasse.buchungLoeschen(pizza.id);
    await a.ab();
    await b.ab();
    const c = await handy(github);
    await c.ab();
    await c.kasse.reiseWaehlen(id);
    for (const h of [a, b, c]) h.umgebung.weiter(60_000);
    await a.kasse.personEntfernen(id, ben.id);
    await a.kasse.waehrungEntfernen(id, 'THB');
    await a.ab();
    await c.ausgabe('Eis').then((e) => c.kasse.buchungLoeschen(e.id));
    for (const h of [c, b, a]) await h.ab();
    for (const h of [a, b, c]) {
      assert.deepEqual(reiseVon(h).personen, ['Anna']);
      assert.deepEqual(reiseVon(h).waehrungen, []);
    }
    b.umgebung.weiter(60_000);
    await b.kasse.personUebernehmen(id, ben.id);
    await b.kasse.waehrungHinzufuegen(id, 'THB');
    for (const h of [b, a, c, b, a]) await h.ab();
    for (const h of [a, b, c]) {
      assert.deepEqual(reiseVon(h).personen, ['Anna', 'Ben']);
      assert.deepEqual(reiseVon(h).waehrungen, [{ code: 'THB', kurs: '' }]);
    }
    assert.equal(b.stand(), a.stand());
    assert.equal(c.stand(), a.stand());
  });

  test('eine neue Reise vom anderen Gerät wechselt die angezeigte Reise nicht', async () => {
    const { a, b } = await zweiHandys();
    await b.starten();
    assert.equal(b.kasse.aktiveReise()?.name, 'Rom');
    a.umgebung.weiter(60_000);
    await a.kasse.reiseAnlegen({ name: 'Wien', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] });
    await a.ab();
    await b.ab();
    assert.equal(b.kasse.reisen().length, 2);
    assert.equal(b.kasse.aktiveReise()?.name, 'Rom');
    await b.starten();
    assert.equal(b.kasse.aktiveReise()?.name, 'Rom');
  });

  for (const [name, loeschenZuletzt, erwartet] of /** @type {const} */ ([
    ['später gelöscht: weg', true, []],
    ['später bearbeitet: bleibt', false, ['Pizza groß']],
  ])) {
    test(`Löschen gegen Bearbeiten, ${name}`, async () => {
      const { a, b } = await zweiHandys();
      const pizza = a.kasse.buchungenDerReise(a.kasse.aktiveReise()?.id ?? '')[0];
      assert.ok(pizza);
      a.umgebung.weiter(loeschenZuletzt ? 60_000 : 10_000);
      b.umgebung.weiter(30_000);
      await a.kasse.buchungLoeschen(pizza.id);
      await b.kasse.buchungSpeichern({ ...pizza, beschreibung: 'Pizza groß' }, pizza.id);
      for (const h of [a, b, a]) await h.ab();
      assert.deepEqual(a.liste(), erwartet);
      assert.equal(b.stand(), a.stand());
    });
  }

  test('nachgehende Uhr: Wer eine Ausgabe eines anderen Geräts ändert, behält seine Änderung', async () => {
    const { github, a } = await zweiHandys();
    const c = await handy(github, { start: '2026-12-20T09:00:00.000Z' });
    await c.ab();
    const pizza = c.kasse.buchungenDerReise(c.kasse.aktiveReise()?.id ?? '')[0];
    assert.ok(pizza);
    await c.kasse.buchungSpeichern({ ...pizza, beschreibung: 'Calzone' }, pizza.id);
    for (const h of [c, a, c]) await h.ab();
    assert.deepEqual(a.liste(), ['Calzone']);
    assert.deepEqual(c.liste(), ['Calzone']);
  });

  test('ohne Änderungen wird nichts geladen und nichts hochgeladen, auch nach einem Neustart', async () => {
    const { github, a, b } = await zweiHandys();
    await a.ab();
    await b.ab();
    for (const neustart of [false, true]) {
      if (neustart) await a.starten();
      const vorher = github.anfragen.length;
      await a.ab();
      assert.equal(github.anfragen.length, vorher + 1, 'nur die Liste der Dateien');
    }
  });

  test('geklontes Handy mit derselben Kennung: Keines überschreibt die Daten des anderen', async () => {
    const { github, a } = await zweiHandys();
    const klon = await handy(github, { einrichten: false });
    for (const [speicher, inhalt] of Object.entries(a.db.daten)) klon.db.daten[speicher] = new Map(structuredClone([...inhalt]));
    for (const [salt, s] of a.schluessel) klon.schluessel.set(salt, s);
    await klon.starten();
    assert.equal(klon.datei(), a.datei());
    await a.ausgabe('Taxi');
    await klon.ausgabe('Museum');
    for (const h of [a, klon, a]) await h.ab();
    assert.deepEqual(a.liste(), ['Museum', 'Pizza', 'Taxi']);
    assert.deepEqual(klon.liste(), a.liste());
  });
});

describe('Störungen', () => {
  test('veraltetes sha: Der Abgleich holt den neuen Stand und versucht es noch einmal', async () => {
    const { github, a } = await zweiHandys();
    await a.ausgabe('Taxi');
    let mal = 0;
    github.stoerung = (methode) => (methode === 'PUT' && ++mal === 1 ? json(409, { message: 'is at 1 but expected 2' }) : undefined);
    await a.ab();
    assert.equal(mal, 2);
  });

  test('Antwort auf das Hochladen verloren: Der nächste Abgleich räumt das auf', async () => {
    const { github, a, b } = await zweiHandys();
    await a.ausgabe('Taxi');
    const echt = github.abrufen;
    let verloren = false;
    github.stoerung = async (methode, pfad) => {
      if (methode !== 'PUT' || verloren) return undefined;
      verloren = true;
      const { init } = github.anfragen.at(-1) ?? assert.fail();
      await echt(`https://api.github.com${pfad}`, init);
      return new TypeError('Failed to fetch');
    };
    await a.abgleich.abgleichen();
    assert.match(a.abgleich.zustand().fehler ?? '', /Keine Verbindung/);
    await a.ab();
    await b.ab();
    assert.deepEqual(b.liste(), ['Pizza', 'Taxi']);
  });

  /** @type {[string, () => Response | Error, RegExp, boolean][]} Name, Antwort, Meldung, ob es von selbst weitergeht */
  const stoerungen = [
    ['kein Netz', () => new TypeError('Failed to fetch'), /Keine Verbindung/, true],
    ['Zeitüberschreitung', () => new DOMException('x', 'TimeoutError'), /antwortet nicht/, true],
    ['Störung bei GitHub', () => json(503, {}), /Störung/, true],
    ['zu viele Anfragen', () => json(403, { message: 'You have exceeded a secondary rate limit.' }), /zu viele Anfragen/, true],
    ['zu viele Anfragen (429)', () => json(429, {}), /zu viele Anfragen/, true],
    ['Dauerkonflikt', () => json(409, {}), /gleichzeitig/, true],
    ['Token abgelaufen', () => json(401, {}), /Token.*abgelaufen/, false],
    ['Token ohne Recht', () => json(403, { message: 'Resource not accessible by personal access token' }), /Contents/, false],
    ['Repository weg', () => json(404, {}), /nicht gefunden/, false],
    ['unerwartet', () => json(418, {}), /418/, false],
    ['kein JSON', () => new Response('<html>', { status: 200 }), /unbrauchbar/, false],
  ];
  for (const [name, antwort, meldung, weiter] of stoerungen) {
    test(`${name}: verständliche Meldung, nichts geht verloren, danach klappt es wieder`, async () => {
      const { github, a, b } = await zweiHandys();
      const zuletzt = a.abgleich.zustand().zuletzt;
      await a.ausgabe('Taxi');
      a.wecker.length = 0;
      github.stoerung = antwort;
      await a.abgleich.abgleichen();
      assert.match(a.abgleich.zustand().fehler ?? '', meldung);
      assert.equal(a.abgleich.zustand().zuletzt, zuletzt);
      assert.equal(a.abgleich.zustand().laeuft, false);
      assert.deepEqual(a.liste(), ['Pizza', 'Taxi']);
      assert.equal(a.wecker.length, weiter ? 1 : 0);
      github.stoerung = null;
      await a.ab();
      await b.ab();
      assert.deepEqual(b.liste(), ['Pizza', 'Taxi']);
    });
  }

  test('beschädigte Datei eines Geräts: Hinweis, die anderen Geräte gleichen weiter ab', async () => {
    const { github, a, b } = await zweiHandys();
    const c = await handy(github);
    await c.ausgabe('Eis').catch(() => {});
    await c.ab();
    github.dateien.set(b.datei(), '{"format":"kaputt"}');
    await c.ausgabe('Eis');
    await c.abgleich.abgleichen();
    await a.abgleich.abgleichen();
    assert.equal(a.abgleich.zustand().fehler, null);
    assert.match(a.abgleich.zustand().hinweise.join(), /anderen Gerät/);
    assert.deepEqual(a.liste(), ['Eis', 'Pizza']);
    await b.ab();
    await a.ab();
  });

  test('Basiswährung auf zwei Geräten verschieden: Hinweis nennt die Reise, nichts wird halb übernommen', async () => {
    const github = falschesGithub();
    const a = await handy(github);
    const reise = await a.kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] });
    await a.ab();
    const b = await handy(github);
    await b.ab();
    await a.ausgabe('Pizza');
    b.umgebung.weiter(60_000);
    await b.kasse.reiseAendern(reise.id, { basiswaehrung: 'USD' });
    await a.ab();
    await b.abgleich.abgleichen();
    assert.match(b.abgleich.zustand().hinweise.join(), /„Rom“ hat in der Datei eines anderen Geräts die Basiswährung EUR/);
    assert.deepEqual(b.liste(), []);
    b.umgebung.weiter(1000);
    await b.kasse.reiseAendern(reise.id, { basiswaehrung: 'EUR' });
    await b.ab();
    assert.deepEqual(b.liste(), ['Pizza']);
  });

  test('Schlüssel vom Gerät verschwunden oder Metadatei ausgetauscht: Passphrase neu eingeben', async () => {
    const { github, a, b } = await zweiHandys();
    a.schluessel.clear();
    await a.abgleich.abgleichen();
    assert.match(a.abgleich.zustand().fehler ?? '', /Passphrase/);
    const anderes = falschesGithub();
    await handy(anderes);
    github.dateien.set('reisekasse.json', anderes.dateien.get('reisekasse.json') ?? '');
    const vorher = github.anzahl('PUT');
    await b.ausgabe('Taxi');
    await b.abgleich.abgleichen();
    assert.match(b.abgleich.zustand().fehler ?? '', /Passphrase/);
    assert.equal(github.anzahl('PUT'), vorher);
  });

  test('Netz bricht zwischen zwei Dateien ab: Was schon übernommen ist, wird auch gezeigt', async () => {
    const { github, a, b } = await zweiHandys();
    const c = await handy(github);
    await c.ab();
    await a.ab();
    await b.ausgabe('Museum');
    await b.ab();
    await c.ausgabe('Eis');
    await c.ab();
    const vorher = a.neues;
    let gelesen = 0;
    github.stoerung = (methode, pfad) => (methode === 'GET' && pfad.includes('geraet-') && ++gelesen === 2 ? new TypeError('Failed to fetch') : undefined);
    await a.abgleich.abgleichen();
    assert.equal(a.liste()?.length, 2);
    assert.equal(a.neues, vorher + 1);
  });

  test('Ausgaben in verschiedenen Basiswährungen: Nur diese Reise bleibt außen vor, alle anderen gleichen weiter ab', async () => {
    const github = falschesGithub();
    const a = await handy(github);
    const rom = await a.kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] });
    a.umgebung.weiter(1000);
    const wien = await a.kasse.reiseAnlegen({ name: 'Wien', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] });
    await a.ab();
    const b = await handy(github);
    await b.ab();
    b.umgebung.weiter(60_000);
    await b.kasse.reiseAendern(rom.id, { basiswaehrung: 'USD' });
    for (const h of [a, b]) {
      await h.kasse.reiseWaehlen(rom.id);
      await h.ausgabe('Pizza');
      await h.kasse.reiseWaehlen(wien.id);
      await h.ausgabe(h === a ? 'Prater' : 'Oper');
    }
    for (const h of [a, b, a]) await h.abgleich.abgleichen();
    for (const h of [a, b]) {
      assert.deepEqual(h.liste(), ['Oper', 'Prater']);
      assert.equal(h.kasse.buchungenDerReise(rom.id).length, 1);
      const { fehler: f, hinweise } = h.abgleich.zustand();
      assert.equal(f, null);
      assert.equal(hinweise.length, 1);
      assert.match(hinweise[0] ?? '', /„Rom“.*Diese Reise wird nicht abgeglichen/);
      assert.doesNotMatch(hinweise[0] ?? '', /nichts übernommen/);
    }
  });

  test('fremde Dateien im Repository stören nicht', async () => {
    const { github, a } = await zweiHandys();
    github.dateien.set('README.md', '# Daten');
    github.dateien.set('geraet-..%2Fx.json', 'x');
    await a.ab();
    assert.equal(github.anzahl('GET', /README|%2F/), 0);
  });
});

describe('Von selbst', () => {
  test('kurz nach Änderungen, für mehrere zusammen nur einmal', async () => {
    const { github, a } = await zweiHandys();
    await a.ab();
    a.wecker.length = 0;
    const vorher = github.anzahl('PUT');
    await a.ausgabe('Taxi');
    await a.ausgabe('Eis');
    assert.deepEqual(a.wecker.map((w) => w.ms), [5000]);
    a.wecker.shift()?.tun();
    await a.abgleich.abgleichen();
    assert.equal(github.anzahl('PUT'), vorher + 1);
    assert.equal(a.wecker.length, 0, 'der eigene Abgleich löst keinen neuen aus');
  });

  test('Änderung während eines laufenden Abgleichs geht danach hoch', async () => {
    const { github, a, b } = await zweiHandys();
    await a.ausgabe('Taxi');
    a.wecker.length = 0;
    let einmal = true;
    github.stoerung = async (methode) => {
      if (methode === 'PUT' && einmal) {
        einmal = false;
        await a.ausgabe('Eis');
      }
    };
    await a.ab();
    assert.equal(a.wecker.length, 1);
    a.wecker.shift()?.tun();
    await a.abgleich.abgleichen();
    await b.ab();
    assert.deepEqual(b.liste(), ['Eis', 'Pizza', 'Taxi']);
  });

  test('ohne Netz wird der Abstand der Versuche größer, bei Erfolg wieder klein', async () => {
    const { github, a } = await zweiHandys();
    a.wecker.length = 0;
    github.stoerung = () => new TypeError('Failed to fetch');
    const abstaende = [];
    for (let i = 0; i < 7; i++) {
      await a.abgleich.abgleichen();
      assert.equal(a.wecker.length, 1);
      abstaende.push((a.wecker[0]?.ms ?? 0) / 60_000);
    }
    assert.deepEqual(abstaende, [1, 2, 4, 8, 16, 30, 30]);
    github.stoerung = null;
    await a.ab();
    assert.equal(a.wecker.length, 0);
  });

  test('Anfragen aufgebraucht: wartet bis zu dem Zeitpunkt, den GitHub nennt', async () => {
    const { github, a } = await zweiHandys();
    a.wecker.length = 0;
    const frei = Math.floor(a.umgebung.jetzt().getTime() / 1000) + 45 * 60;
    github.stoerung = () => json(403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(frei) });
    await a.abgleich.abgleichen();
    assert.equal(a.wecker[0]?.ms, 45 * 60_000);
  });

  test('Wecker klingelt nach der Uhr des Handys zu früh: Er wird neu gestellt, statt stehen zu bleiben', async () => {
    const { github, a } = await zweiHandys();
    a.wecker.length = 0;
    const frei = Math.floor(a.umgebung.jetzt().getTime() / 1000) + 20 * 60;
    github.stoerung = () => json(403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(frei) });
    await a.abgleich.abgleichen();
    github.stoerung = null;
    await a.ausgabe('Taxi');
    a.umgebung.weiter(20 * 60_000 - 4000);
    const vorher = github.anfragen.length;
    a.wecker.shift()?.tun();
    assert.equal(github.anfragen.length, vorher, 'GitHub möchte noch keinen Versuch');
    assert.deepEqual(a.wecker.map((w) => w.ms), [3000]);
    a.umgebung.weiter(3000);
    a.wecker.shift()?.tun();
    await a.abgleich.abgleichen();
    assert.equal(a.abgleich.zustand().fehler, null);
  });

  test('nach ungültigem Token keine Versuche von selbst, bis man es behebt: GitHub sperrt sonst', async () => {
    const { github, a } = await zweiHandys();
    github.stoerung = () => json(401, {});
    await a.abgleich.abgleichen();
    a.wecker.length = 0;
    const vorher = github.anfragen.length;
    await a.ausgabe('Taxi');
    await a.abgleich.anstossen();
    assert.equal(github.anfragen.length, vorher);
    assert.equal(a.wecker.length, 0);
    github.stoerung = null;
    await a.abgleich.einrichten(EINRICHTUNG);
    await a.abgleich.anstossen();
    assert.equal(a.abgleich.zustand().fehler, null);
  });

  test('nicht eingerichtet: keine einzige Anfrage', async () => {
    const github = falschesGithub();
    const a = await handy(github, { einrichten: false });
    await a.kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] });
    await a.abgleich.anstossen();
    await a.abgleich.abgleichen();
    assert.deepEqual([github.anfragen.length, a.wecker.length], [0, 0]);
  });

  test('zweimal gleichzeitig angestoßen läuft nur einmal; Beobachter sehen Anfang und Ende', async () => {
    const { github, a } = await zweiHandys();
    await a.ab();
    const vorher = github.anfragen.length;
    /** @type {boolean[]} */
    const gesehen = [];
    a.abgleich.beobachten(() => gesehen.push(a.abgleich.zustand().laeuft));
    await Promise.all([a.abgleich.abgleichen(), a.abgleich.abgleichen()]);
    assert.equal(github.anfragen.length, vorher + 1);
    assert.deepEqual(gesehen, [true, false]);
  });
});

describe('Einrichten in zwei Schritten', () => {
  test('nach dem Zugang steht fest, ob man eine Passphrase ausdenkt, eingibt oder keine braucht', async () => {
    const github = falschesGithub();
    const a = await handy(github, { einrichten: false });
    assert.equal(await a.abgleich.zugangPruefen(EINRICHTUNG), 'neu');
    assert.equal(github.anzahl('PUT'), 0, 'prüfen schreibt nichts');
    await a.abgleich.einrichten(EINRICHTUNG);
    const b = await handy(github, { einrichten: false });
    assert.equal(await b.abgleich.zugangPruefen(EINRICHTUNG), 'eingeben');
    assert.equal(b.abgleich.zustand().eingerichtet, false);
    assert.equal(await a.abgleich.zugangPruefen(EINRICHTUNG), 'bekannt');
  });

  test('neues Token ohne Passphrase: Der Zeitpunkt des letzten Abgleichs bleibt, nichts wird neu geladen', async () => {
    const { github, a } = await zweiHandys();
    await a.ab();
    const { zuletzt } = a.abgleich.zustand();
    github.token = 'neues-erfundenes-token';
    await a.abgleich.abgleichen();
    assert.equal(a.abgleich.zustand().beheben, 'zugang');
    await a.abgleich.einrichten({ ...ZUGANG, token: github.token, tokenBis: '2027-12-20', passphrase: null });
    assert.equal(a.abgleich.zustand().zuletzt, zuletzt);
    assert.equal(a.abgleich.zustand().fehler, null);
    const vorher = github.anfragen.length;
    await a.ab();
    assert.equal(github.anfragen.length, vorher + 1);
    await a.starten();
    await a.ab();
    assert.equal(a.abgleich.zugang()?.tokenBis, '2027-12-20');
  });

  test('leeres Token heißt unverändert, aber nur für dasselbe Repository', async () => {
    const { github, a } = await zweiHandys();
    await a.abgleich.einrichten({ ...ZUGANG, token: '', tokenBis: '2027-12-20', passphrase: null });
    await a.ab();
    const vorher = github.anfragen.length;
    await assert.rejects(a.abgleich.zugangPruefen({ ...ZUGANG, repo: 'anderes', token: '', tokenBis: '' }), fehler(/Token/));
    assert.equal(github.anfragen.length, vorher);
  });

  test('die Oberfläche bekommt das Token nie zu sehen', async () => {
    const { a } = await zweiHandys();
    assert.deepEqual(a.abgleich.zugang(), { eigentuemer: ZUGANG.eigentuemer, repo: ZUGANG.repo, tokenBis: '' });
    assert.ok(!JSON.stringify(a.abgleich.zustand()).includes(ZUGANG.token));
  });

  test('Schlüssel verschwunden: Nur die Passphrase ist neu einzugeben', async () => {
    const { a } = await zweiHandys();
    a.schluessel.clear();
    await a.abgleich.abgleichen();
    assert.equal(a.abgleich.zustand().beheben, 'passphrase');
    await assert.rejects(a.abgleich.passphraseEingeben('ganz andere Wörter hier'), /falsch/);
    await a.abgleich.passphraseEingeben(PASSPHRASE);
    await a.ab();
  });

  test('Schlüssel verschwunden und das eingetragene Datum vorbei: Die Passphrase genügt, wenn das Token noch gilt', async () => {
    const { a } = await zweiHandys();
    await a.abgleich.einrichten({ ...EINRICHTUNG, tokenBis: '2026-12-21' });
    a.umgebung.weiter(5 * 86_400_000);
    a.schluessel.clear();
    await a.abgleich.abgleichen();
    await a.abgleich.passphraseEingeben(PASSPHRASE);
    await a.ab();
    assert.equal(a.abgleich.zugang()?.tokenBis, '2026-12-21');
    await assert.rejects(a.abgleich.zugangPruefen({ ...ZUGANG, tokenBis: '2026-12-21' }), fehler(/Vergangenheit/));
  });

  test('neu eingerichtet, während noch ein Abgleich mit dem alten Token läuft: Dessen Fehler zählt nicht mehr', async () => {
    const { github, a } = await zweiHandys();
    github.token = 'neues-erfundenes-token';
    const alt = a.abgleich.abgleichen();
    await a.abgleich.einrichten({ ...EINRICHTUNG, token: github.token });
    await alt;
    assert.equal(a.abgleich.zustand().fehler, null);
    await a.ab();
  });
});

describe('Wann der Nutzer etwas tun muss', () => {
  const gut = { eingerichtet: true, laeuft: false, zuletzt: null, fehler: null, vorlaeufig: false, beheben: null, hinweise: [], tokenBis: '' };
  const HEUTE = '2026-12-20';
  /** @type {[string, Partial<import('../../app/js/abgleich.js').Zustand>, { text: RegExp, beheben: string | null } | null][]} */
  const faelle = [
    ['alles gut', {}, null],
    ['ohne Netz', { fehler: 'Keine Verbindung', vorlaeufig: true }, null],
    ['Token abgelaufen', { fehler: 'Das Token ist ungültig', beheben: 'zugang' }, { text: /ungültig/, beheben: 'zugang' }],
    ['ein Gerät macht Probleme', { hinweise: ['Eins.', 'Zwei.'] }, { text: /^Eins\. Zwei\.$/, beheben: null }],
    ['Token läuft in 14 Tagen ab', { tokenBis: '2027-01-03' }, { text: /läuft am 03\.01\.2027 ab/, beheben: 'zugang' }],
    ['Token läuft in 15 Tagen ab', { tokenBis: '2027-01-04' }, null],
    ['Token läuft heute ab', { tokenBis: HEUTE }, { text: /läuft am 20\.12\.2026 ab/, beheben: 'zugang' }],
    ['Datum vorbei', { tokenBis: '2026-12-19' }, { text: /seit dem 19\.12\.2026 abgelaufen/, beheben: 'zugang' }],
    ['ohne Netz und Token läuft ab', { fehler: 'Keine Verbindung', vorlaeufig: true, tokenBis: '2026-12-25' }, { text: /läuft am/, beheben: 'zugang' }],
    ['nicht eingerichtet', { eingerichtet: false, tokenBis: HEUTE }, null],
  ];
  for (const [name, felder, erwartet] of faelle) {
    test(name, () => {
      const problem = abgleichProblem({ ...gut, ...felder }, HEUTE);
      if (erwartet === null) assert.equal(problem, null);
      else {
        assert.match(problem?.text ?? '', erwartet.text);
        assert.equal(problem?.beheben, erwartet.beheben);
      }
    });
  }
});
