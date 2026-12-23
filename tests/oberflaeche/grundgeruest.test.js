// @ts-check
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { starteEdge, HANDY } from './edge.js';
import { starteServer } from '../../werkzeuge/server.js';

/** @type {Awaited<ReturnType<typeof starteEdge>>} */
let edge;
/** @type {Awaited<ReturnType<typeof starteServer>>} */
let server;

before(async () => {
  server = await starteServer();
  edge = await starteEdge();
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

test('App startet in Handy-Breite mit Manifest und strenger CSP', async () => {
  const { seite } = edge;
  await seite.oeffne(server.url);
  assert.equal(await seite.werte('document.title'), 'Reisekasse');
  assert.equal(await seite.werte('innerWidth'), HANDY.breite);
  assert.equal(await seite.werte('document.querySelector("link[rel=manifest]").getAttribute("href")'), 'manifest.webmanifest');
  const csp = await seite.werte('document.querySelector("meta[http-equiv=Content-Security-Policy]").content');
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /connect-src 'self' https:\/\/api\.frankfurter\.dev https:\/\/api\.github\.com(;|$)/, 'nur die eigene Seite, die Kurs-API und GitHub');
  assert.doesNotMatch(csp.replace(' https://api.frankfurter.dev https://api.github.com;', ';'), /unsafe-inline|unsafe-eval|https?:|\*/, 'kein anderes Ziel');
  const manifest = await seite.werte('fetch("manifest.webmanifest").then((a) => a.json())');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.lang, 'de');
});

test('App startet offline aus dem Zwischenspeicher', async () => {
  const { seite } = edge;
  await seite.oeffne(server.url);
  await seite.warte('navigator.serviceWorker.controller !== null', 10000);
  await server.schliessen();
  await seite.neuLaden();
  await seite.warteAufElement('#app');
  assert.equal(await seite.werte('document.title'), 'Reisekasse');
  assert.equal(await seite.werte('document.querySelectorAll("script[type=module]").length'), 1);
  assert.deepEqual(seite.konsolenfehler, []);
});
