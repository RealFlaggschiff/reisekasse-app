// @ts-check
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { starteEdge } from './edge.js';
import { abgleichLaden } from '../../app/js/abgleich.js';
import { kasseLaden } from '../../app/js/kasse.js';
import { falschesGithub, ZUGANG } from '../einheit/falsches-github.js';
import { speicherImArbeitsspeicher, testUmgebung } from '../einheit/hilfen.js';
import { starteServer } from '../../werkzeuge/server.js';

/** @type {Awaited<ReturnType<typeof starteEdge>>} */
let edge;
/** @type {Awaited<ReturnType<typeof starteServer>>} */
let server;
const EINRICHTUNG = { ...ZUGANG, passphrase: 'vier bunte Käfer wandern' };
const github = falschesGithub();

before(async () => {
  server = await starteServer();
  edge = await starteEdge();
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

/** Das zweite Handy läuft in Node, mit denselben Modulen und demselben nachgebauten GitHub. */
async function zweitesHandy() {
  const db = speicherImArbeitsspeicher();
  const umgebung = testUmgebung(new Date().toISOString(), 'zweites');
  const kasse = await kasseLaden(db, umgebung);
  /** @type {Map<string, CryptoKey>} */
  const schluessel = new Map();
  const abgleich = await abgleichLaden({
    kasse,
    db,
    abrufen: github.abrufen,
    ablageOeffnen: async () => ({ laden: async (s) => schluessel.get(s), ablegen: async (s, k) => void schluessel.set(s, k) }),
    jetzt: umgebung.jetzt,
    zufall: (n) => webcrypto.getRandomValues(new Uint8Array(n)),
    pause: async () => {},
    spaeter: () => () => {},
    beiNeuem: () => {},
  });
  await abgleich.einrichten(EINRICHTUNG);
  return { kasse, abgleich, umgebung };
}

test('zwei Geräte gleichen in der echten App ab: beim Start, nach einer Änderung und beim Zurückkehren in die App', async () => {
  const { seite } = edge;
  const b = await zweitesHandy();
  const reise = await b.kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }] });
  const [anna = ''] = reise.personenIds;
  const ausgabe = (/** @type {string} */ beschreibung) =>
    b.kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-19', beschreibung, betrag: 3000, bezahltVon: anna, fuerPersonen: reise.personenIds });
  await ausgabe('Pizza');
  await b.abgleich.abgleichen();

  await seite.githubErsetzen(github.abrufen);
  await seite.oeffne(server.url);
  await seite.warteAufElement('#app h1');
  const vorEinrichtung = github.anfragen.length;
  // Einrichten geht in der App erst mit 8c, deshalb hier über die Module, wie es die Einstellungen dann tun.
  await seite.werte(`(async () => {
    const { abgleichLaden } = await import('./js/abgleich.js');
    const { datenbankOeffnen } = await import('./js/datenbank.js');
    const { schluesselablageOeffnen } = await import('./js/schluesselablage.js');
    const abgleich = await abgleichLaden({
      db: await datenbankOeffnen(),
      abrufen: (url, o) => fetch(url, o),
      ablageOeffnen: schluesselablageOeffnen,
      zufall: (n) => crypto.getRandomValues(new Uint8Array(n)),
    });
    await abgleich.einrichten(${JSON.stringify(EINRICHTUNG)});
  })()`);
  assert.ok(github.anfragen.length > vorEinrichtung);

  await seite.neuLaden();
  // Das leere Formular „Neue Reise“ macht den Reisen vom anderen Gerät von selbst Platz.
  await seite.warte(`document.body.innerText.includes('Pizza')`, 10000);
  assert.equal(await seite.text('#reise-titel'), 'Rom');

  await seite.tippe('#neue-ausgabe');
  await seite.fuelle('#betrag', '12,50');
  await seite.fuelle('#beschreibung', 'Taxi');

  // Währenddessen kommt etwas vom anderen Gerät: Das halb ausgefüllte Formular bleibt.
  b.umgebung.weiter(1000);
  await ausgabe('Museum');
  await b.abgleich.abgleichen();
  const vorher = github.anfragen.length;
  await seite.werte(`document.dispatchEvent(new Event('visibilitychange'))`);
  for (let i = 0; i < 100 && github.anfragen.length < vorher + 3; i++) await new Promise((f) => setTimeout(f, 50));
  assert.equal(await seite.werte(`document.querySelector('#betrag').value`), '12,50');
  assert.equal(await seite.werte(`document.querySelector('#beschreibung').value`), 'Taxi');

  await seite.tippe('#speichern');
  await seite.warteAufElement('#neue-ausgabe');
  for (const text of ['Pizza', 'Taxi', 'Museum']) assert.ok((await seite.text('#app')).includes(text), text);

  const namen = () => b.kasse.buchungenDerReise(reise.id).map((x) => x.beschreibung).sort();
  for (let i = 0; i < 40 && namen().length < 3; i++) {
    await new Promise((f) => setTimeout(f, 250));
    await b.abgleich.abgleichen();
  }
  assert.deepEqual(namen(), ['Museum', 'Pizza', 'Taxi']);

  // Neue Daten erscheinen in der Liste von selbst, ohne Tippen.
  b.umgebung.weiter(1000);
  await ausgabe('Eis');
  await b.abgleich.abgleichen();
  await seite.warte(`!document.querySelector('#rueckgaengig')`, 8000);
  await seite.werte(`window.dispatchEvent(new Event('online'))`);
  await seite.warte(`document.body.innerText.includes('Eis')`);
  assert.deepEqual(seite.konsolenfehler, []);
});

test('ohne nachgebautes GitHub kommt kein Test hinaus', async () => {
  const { seite } = edge;
  await seite.sende('Fetch.disable');
  assert.equal(await seite.werte(`fetch('https://api.github.com/').then(() => 'erreicht', () => 'gesperrt')`), 'gesperrt');
});
