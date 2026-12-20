// @ts-check
/**
 * GitHub Pages liefert die App unter einem Unterpfad aus (…github.io/reisekasse-app/).
 * Alle Pfade müssen deshalb relativ sein; das prüft dieser Test mit demselben Unterpfad.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { starteEdge } from './edge.js';
import { starteServer } from '../../werkzeuge/server.js';

/** @type {Awaited<ReturnType<typeof starteEdge>>} */
let edge;
/** @type {Awaited<ReturnType<typeof starteServer>>} */
let server;

before(async () => {
  server = await starteServer(0, '/reisekasse-app/');
  edge = await starteEdge();
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

test('der Server liefert nur unter dem Unterpfad aus', async () => {
  assert.match(server.url, /\/reisekasse-app\/$/);
  assert.equal((await fetch(new URL('/index.html', server.url))).status, 404);
  assert.equal((await fetch(new URL('index.html', server.url))).status, 200);
});

test('App, Manifest und Service Worker funktionieren unter dem Unterpfad, auch offline', async () => {
  const { seite } = edge;
  await seite.oeffne(server.url);
  await seite.warteAufText('h1', 'Erste Reise anlegen');
  const manifest = await seite.werte('fetch(document.querySelector("link[rel=manifest]").href).then((a) => a.json())');
  assert.equal(new URL(manifest.start_url, new URL('manifest.webmanifest', server.url)).href, server.url);
  await seite.warte('navigator.serviceWorker.controller !== null', 10000);
  assert.equal(await seite.werte('navigator.serviceWorker.controller.scriptURL'), new URL('sw.js', server.url).href);

  await server.schliessen();
  await seite.neuLaden();
  await seite.warteAufText('h1', 'Erste Reise anlegen');
  assert.deepEqual(seite.konsolenfehler, []);
});
