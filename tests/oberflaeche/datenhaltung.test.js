// @ts-check
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { starteEdge } from './edge.js';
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

const GERAETEKENNUNG = `new Promise((fertig, fehler) => {
  const a = indexedDB.open('reisekasse');
  a.onerror = () => fehler(a.error);
  a.onsuccess = () => {
    const lesen = a.result.transaction('einstellungen').objectStore('einstellungen').get('geraet');
    lesen.onsuccess = () => { fertig(lesen.result?.geraetId ?? null); a.result.close(); };
  };
})`;

test('Gerätekennung entsteht beim ersten Start und bleibt nach dem Neuladen gleich', async () => {
  const { seite } = edge;
  await seite.oeffne(server.url);
  await seite.warteAufElement('h1');
  const erste = await seite.werte(GERAETEKENNUNG);
  assert.match(erste, /^[0-9a-f-]{36}$/);
  await seite.neuLaden();
  await seite.warteAufElement('h1');
  assert.equal(await seite.werte(GERAETEKENNUNG), erste);
  assert.deepEqual(seite.konsolenfehler, []);
});
