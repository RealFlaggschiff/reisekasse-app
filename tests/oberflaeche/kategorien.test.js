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
  await edge.seite.oeffne(server.url);
  await reiseAnlegen(edge.seite, 'Alpen', ['Anna', 'Ben']);
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

const LISTE_ZU = 'document.querySelector("#kategorien").hidden';

test('die Kategorie folgt der Beschreibung, bis man selbst eine wählt', async () => {
  const { seite } = edge;
  await seite.tippe('#neue-ausgabe');
  assert.equal(await seite.text('#kategorie'), '📦 Sonstiges · automatisch');
  await seite.fuelle('#beschreibung', 'Hütte');
  assert.equal(await seite.text('#kategorie'), '🏨 Unterkunft · automatisch');
  assert.equal(await seite.werte(LISTE_ZU), true);

  await seite.tippe('#kategorie');
  assert.equal(await seite.werte(LISTE_ZU), false);
  assert.equal(await seite.werte('document.querySelectorAll("#kategorien .chip").length'), 15);
  assert.deepEqual(await gewaehlt(seite, '#kategorien'), ['🏨 Unterkunft']);
  await chipTippen(seite, '#kategorien', '🍻 Getränke');
  assert.equal(await seite.werte(LISTE_ZU), true);
  assert.equal(await seite.text('#kategorie'), '🍻 Getränke');

  await seite.fuelle('#beschreibung', 'Pizza');
  assert.equal(await seite.text('#kategorie'), '🍻 Getränke');
  await seite.fuelle('#betrag', '20');
  await seite.tippe('#speichern');
  await seite.warteAufElement('#ausgaben');
  // 5d: Symbol der Kategorie vor der Beschreibung in der Liste.
  assert.equal(await seite.text('#ausgaben .buchung .kategorie-symbol'), '🍻');
  assert.equal(await seite.werte('document.querySelector("#ausgaben .buchung .kategorie-symbol").title'), 'Getränke');

  await seite.tippe('#ausgaben .buchung');
  await seite.warteAufText('h1', 'Ausgabe bearbeiten');
  assert.equal(await seite.text('#kategorie'), '🍻 Getränke');
  await seite.tippe('.kopf .link');
  await seite.warteAufElement('#ausgaben');
});

test('eine früher selbst gewählte Kategorie gilt für dieselbe Beschreibung', async () => {
  const { seite } = edge;
  await seite.tippe('#neue-ausgabe');
  await seite.fuelle('#beschreibung', 'pizza');
  assert.equal(await seite.text('#kategorie'), '🍻 Getränke · automatisch');
  await seite.fuelle('#beschreibung', 'Pizza mit Ben');
  assert.equal(await seite.text('#kategorie'), '🍽 Essen gehen · automatisch');
  await seite.tippe('.kopf .link');
  await seite.warteAufElement('#ausgaben');
});
