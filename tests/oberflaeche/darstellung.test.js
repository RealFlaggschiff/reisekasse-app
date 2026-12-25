// @ts-check
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { starteEdge } from './edge.js';
import { chipTippen, gewaehlt, reiseAnlegen } from './hilfen.js';
import { starteServer } from '../../werkzeuge/server.js';

/** @type {Awaited<ReturnType<typeof starteEdge>>} */
let edge;
/** @type {Awaited<ReturnType<typeof starteServer>>} */
let server;

before(async () => {
  server = await starteServer();
  edge = await starteEdge();
  await handy('light');
  await edge.seite.oeffne(server.url);
  await reiseAnlegen(edge.seite, 'Rom', ['Anna', 'Ben']);
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

const HELL = 'rgb(244, 245, 243)';
const DUNKEL = 'rgb(18, 18, 18)';

/** Stellt das Handy auf hell oder dunkel. @param {'light' | 'dark'} modus */
async function handy(modus) {
  await edge.seite.sende('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: modus }] });
}
const hintergrund = () => edge.seite.werte('getComputedStyle(document.body).backgroundColor');
const zuDenEinstellungen = async () => {
  await edge.seite.werte("location.hash = 'app-einstellungen'");
  await edge.seite.warteAufElement('#darstellung');
};

test('automatisch folgt dem Handy, auch wenn es umschaltet, während die App offen ist', async () => {
  await zuDenEinstellungen();
  assert.deepEqual(await gewaehlt(edge.seite, '#darstellung'), ['Automatisch']);
  assert.equal(await hintergrund(), HELL);
  await handy('dark');
  await edge.seite.warte(`getComputedStyle(document.body).backgroundColor === '${DUNKEL}'`);
  await handy('light');
  await edge.seite.warte(`getComputedStyle(document.body).backgroundColor === '${HELL}'`);
});

test('„Dunkel“ gilt sofort, bleibt nach dem Neuladen und steht schon vor dem Laden der App fest', async () => {
  const { seite } = edge;
  await chipTippen(seite, '#darstellung', 'Dunkel');
  assert.deepEqual(await gewaehlt(seite, '#darstellung'), ['Dunkel']);
  assert.equal(await hintergrund(), DUNKEL);
  assert.equal(await seite.werte('getComputedStyle(document.documentElement).colorScheme'), 'dark');
  await seite.neuLaden();
  assert.equal(await hintergrund(), DUNKEL);
  // Kein Aufblitzen: Das Skript steht im Kopf und wartet nicht auf die Module.
  assert.equal(await seite.werte('(() => { const s = document.querySelector("head script[src=\'js/darstellung.js\']"); return s !== null && s.type !== "module" && !s.defer && !s.async; })()'), true);
});

test('„Hell“ geht auch, wenn das Handy dunkel ist; „Automatisch“ folgt wieder dem Handy', async () => {
  const { seite } = edge;
  await handy('dark');
  await zuDenEinstellungen();
  await chipTippen(seite, '#darstellung', 'Hell');
  assert.equal(await hintergrund(), HELL);
  assert.equal(await seite.werte('getComputedStyle(document.documentElement).colorScheme'), 'light');
  await chipTippen(seite, '#darstellung', 'Automatisch');
  assert.equal(await hintergrund(), DUNKEL);
  assert.deepEqual(seite.konsolenfehler, []);
});

test('ein unbekannter gespeicherter Wert zählt als „Automatisch“', async () => {
  const { seite } = edge;
  await handy('light');
  await seite.werte("localStorage.setItem('darstellung', 'lila')");
  await seite.neuLaden();
  await zuDenEinstellungen();
  assert.deepEqual(await gewaehlt(seite, '#darstellung'), ['Automatisch']);
  assert.equal(await hintergrund(), HELL);
});
