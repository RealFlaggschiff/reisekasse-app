// @ts-check
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { starteEdge } from './edge.js';
import { reiseAnlegen } from './hilfen.js';
import { falschesGithub, ZUGANG } from '../einheit/falsches-github.js';
import { starteServer } from '../../werkzeuge/server.js';

/** @type {Awaited<ReturnType<typeof starteEdge>>} */
let edge;
/** @type {Awaited<ReturnType<typeof starteServer>>} */
let server;
const github = falschesGithub();

before(async () => {
  server = await starteServer();
  edge = await starteEdge();
  await edge.seite.githubErsetzen(github.abrufen);
  await edge.seite.oeffne(server.url);
  await reiseAnlegen(edge.seite, 'Rom', ['Anna', 'Ben']);
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

test('ohne Einrichtung kein Symbol und keine Anfrage', async () => {
  const { seite } = edge;
  assert.equal(await seite.werte(`document.querySelector('#abgleichen')`), null);
  assert.equal(github.anfragen.length, 0);
});

test('erstes Gerät: Zugang prüfen, Passphrase ausdenken, danach liegt der Stand verschlüsselt bei GitHub', async () => {
  const { seite } = edge;
  const wert = (/** @type {string} */ feld, /** @type {string} */ was) => seite.werte(`document.querySelector('${feld}').${was}`);
  await seite.werte(`location.hash = 'einstellungen'`);
  await seite.tippe('#abgleich-einrichten');
  await seite.warteAufText('h1', 'Zugang zu GitHub');

  await seite.tippe('#abgleich-weiter');
  await seite.warte(`document.querySelector('#abgleich-fehler').textContent.includes('Benutzernamen')`);
  assert.equal(github.anfragen.length, 0);
  await seite.fuelle('#abgleich-name', ZUGANG.eigentuemer);
  await seite.fuelle('#abgleich-token', 'falsch');
  assert.equal(await wert('#abgleich-token', 'type'), 'password');
  // Eine Rechtschreibprüfung im Netz bekäme sonst Token und Passphrase zu sehen.
  assert.equal(await wert('#abgleich-token', 'spellcheck'), false);
  await seite.tippe('#abgleich-weiter');
  await seite.warte(`document.querySelector('#abgleich-fehler').textContent.includes('Token ist ungültig')`);
  await seite.fuelle('#abgleich-token', ZUGANG.token);
  await seite.tippe('#abgleich-weiter');

  await seite.warteAufText('h1', 'Passphrase ausdenken');
  assert.match(await seite.text('#app'), /Passphrase gut aufheben/);
  assert.deepEqual([await wert('#abgleich-passphrase', 'type'), await wert('#abgleich-passphrase', 'spellcheck')], ['text', false]);
  await seite.tippe('#abgleich-passphrase-zeigen');
  assert.equal(await wert('#abgleich-passphrase', 'type'), 'password');

  // Zurück verliert nichts.
  await seite.tippe('#abgleich-zurueck');
  await seite.warteAufText('h1', 'Zugang zu GitHub');
  assert.equal(await wert('#abgleich-token', 'value'), ZUGANG.token);
  await seite.tippe('#abgleich-weiter');
  await seite.warteAufText('h1', 'Passphrase ausdenken');

  await seite.fuelle('#abgleich-passphrase', 'zu kurz');
  await seite.tippe('#abgleich-weiter');
  await seite.warte(`document.querySelector('#abgleich-fehler').textContent.includes('mindestens 12 Zeichen')`);
  assert.equal(github.dateien.size, 0);
  await seite.fuelle('#abgleich-passphrase', 'vier bunte Käfer wandern');
  await seite.tippe('#abgleich-weiter');
  await seite.warteAufText('h1', 'Einstellungen');
  assert.match(await seite.text('.meldung'), /Abgleich ist eingerichtet/);
  await seite.warte(`document.querySelector('#abgleich-stand').innerText.includes('Zuletzt synchronisiert heute')`);
  assert.equal(github.dateien.size, 2);
  assert.doesNotMatch([...github.dateien.values()].join(), /\bRom\b/);

  const vorher = github.anfragen.length;
  await seite.tippe('#abgleich-jetzt');
  await seite.warte(`document.querySelector('#abgleich-stand').innerText.includes('Zuletzt synchronisiert heute')`);
  for (let i = 0; i < 40 && github.anfragen.length === vorher; i++) await new Promise((f) => setTimeout(f, 50));
  assert.equal(github.anfragen.length, vorher + 1);
});

test('Hinweis mit „Beheben“ passt auch auf das schmalste Handy', async () => {
  const { seite } = edge;
  await seite.werte(`location.hash = 'ausgaben'`);
  await seite.sende('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 2, mobile: true });
  github.token = 'anderes';
  await seite.tippe('#abgleichen');
  await seite.warteAufElement('#abgleich-beheben');
  assert.equal(await seite.werte('document.documentElement.scrollWidth'), 320);
  // 401 (falsches Token) und 404 (noch leeres Repository) schreibt der Browser selbst in die Konsole.
  assert.deepEqual(seite.konsolenfehler.filter((f) => !/status of (401|404)/.test(f)), []);
});
