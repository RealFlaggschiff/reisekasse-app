// @ts-check
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { starteEdge } from './edge.js';
import { abgleichLaden } from '../../app/js/abgleich.js';
import { kasseLaden } from '../../app/js/kasse.js';
import { falschesGithub, json, ZUGANG } from '../einheit/falsches-github.js';
import { speicherImArbeitsspeicher, testUmgebung } from '../einheit/hilfen.js';
import { starteServer } from '../../werkzeuge/server.js';

/** @type {Awaited<ReturnType<typeof starteEdge>>} */
let edge;
/** @type {Awaited<ReturnType<typeof starteServer>>} */
let server;
const EINRICHTUNG = { ...ZUGANG, tokenBis: '', passphrase: 'vier bunte Käfer wandern' };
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
  // Ein frisches Handy ohne Reise kommt schon beim Anlegen der ersten Reise zur Einrichtung.
  await seite.tippe('#abgleich-einrichten');
  await seite.fuelle('#abgleich-name', ZUGANG.eigentuemer);
  assert.equal(await seite.werte(`document.querySelector('#abgleich-repo').value`), 'reisekasse-daten');
  await seite.fuelle('#abgleich-token', ZUGANG.token);
  await seite.tippe('#abgleich-weiter');
  await seite.warteAufText('h1', 'Passphrase eingeben');
  await seite.fuelle('#abgleich-passphrase', 'vier bunte Kaefer wandern');
  await seite.tippe('#abgleich-weiter');
  await seite.warte(`document.querySelector('#abgleich-fehler').textContent.includes('falsch')`);
  await seite.fuelle('#abgleich-passphrase', EINRICHTUNG.passphrase);
  await seite.tippe('#abgleich-weiter');
  await seite.warte(`document.querySelector('#reisen-liste')?.innerText.includes('Rom')`, 10000);
  assert.match(await seite.text('.meldung'), /Abgleich ist eingerichtet/);

  await seite.neuLaden();
  await seite.werte(`location.hash = '#ausgaben'`);
  await seite.warteAufElement('#neue-ausgabe');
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

test('Symbol neben der Lupe: Text nur nach dem Antippen, bei Problemen „!“ mit Grund und „Beheben“', async () => {
  const { seite } = edge;
  const problem = () => seite.werte(`document.querySelector('#abgleichen').classList.contains('mit-problem')`);
  await seite.warte(`!document.querySelector('#abgleichen').classList.contains('laeuft')`);
  assert.equal(await seite.werte(`document.querySelector('#abgleich-text').hidden`), true);
  await seite.tippe('#abgleichen');
  await seite.warte(`/^✓ Abgeglichen heute, \\d\\d:\\d\\d$/.test(document.querySelector('#abgleich-text').innerText)`);
  await seite.warte(`document.querySelector('#abgleich-text').hidden`, 9000);

  // Störung, die von selbst vorbeigeht: Grund als Text, kein „!“.
  github.stoerung = () => json(503, {});
  await seite.tippe('#abgleichen');
  await seite.warte(`document.querySelector('#abgleich-text').innerText.includes('Störung')`);
  assert.equal(await problem(), false);
  github.stoerung = null;

  github.token = 'neues-erfundenes-token';
  await seite.tippe('#abgleichen');
  await seite.warte(`document.querySelector('#abgleich-text').innerText.includes('Token')`);
  assert.equal(await problem(), true);
  assert.match(await seite.text('#abgleich-text'), /Zuletzt abgeglichen heute, \d\d:\d\d/);
  assert.equal(await seite.werte(`document.querySelector('#abgleichen').getAttribute('aria-label')`), 'Abgleich: Problem ansehen');

  await seite.tippe('#abgleich-beheben');
  await seite.warteAufText('h1', 'Zugang zu GitHub');
  assert.equal(await seite.werte(`document.querySelector('#abgleich-name').value`), ZUGANG.eigentuemer);
  assert.equal(await seite.werte(`document.querySelector('#abgleich-token').value`), '');
  await seite.fuelle('#abgleich-token', github.token);
  await seite.werte(`document.querySelector('#abgleich-bis').value = '2199-12-20'`);
  await seite.tippe('#abgleich-weiter');
  // Die Passphrase kennt das Gerät noch, Schritt 2 entfällt.
  await seite.warteAufText('h1', 'Einstellungen');
  await seite.warte(`document.querySelector('#abgleich-stand').innerText.includes('Zuletzt synchronisiert heute')`);
  assert.match(await seite.text('#abgleich-stand'), /beispiel\/reisekasse-daten\s+Token gültig bis 20\.12\.2199/);
  // 401 und 503 schreibt der Browser selbst in die Konsole.
  assert.deepEqual(seite.konsolenfehler.filter((f) => !/status of (401|503)/.test(f)), []);
});

test('ohne nachgebautes GitHub kommt kein Test hinaus', async () => {
  const { seite } = edge;
  await seite.sende('Fetch.disable');
  assert.equal(await seite.werte(`fetch('https://api.github.com/').then(() => 'erreicht', () => 'gesperrt')`), 'gesperrt');
});
