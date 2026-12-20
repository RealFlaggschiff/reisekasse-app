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

/** Keine waagerechte Scrollleiste in Handy-Breite. */
const PASST_IN_DIE_BREITE = 'document.documentElement.scrollWidth <= innerWidth';

test('erster Start: Reise anlegen, Fehler bei fehlenden Personen', async () => {
  const { seite } = edge;
  await seite.oeffne(server.url);
  assert.equal(await seite.text('h1'), 'Erste Reise anlegen');
  assert.ok(await seite.werte(PASST_IN_DIE_BREITE));

  await seite.fuelle('#reise-name', 'Thailand 2027');
  await seite.tippe('#reise-anlegen');
  assert.match(await seite.text('.fehler'), /mindestens eine Person/);

  await seite.fuelle('#person-name', 'Anna');
  await seite.tippe('#person-hinzufuegen');
  await seite.fuelle('#person-name', 'Ben');
  await seite.tippe('#person-hinzufuegen');
  assert.deepEqual(await seite.texte('#personen-auswahl .chip'), ['Anna ×', 'Ben ×']);
  await seite.tippe('#reise-anlegen');

  assert.equal(await seite.text('#reise-titel'), 'Thailand 2027');
  assert.match(await seite.text('.meldung'), /angelegt/);
  assert.ok(await seite.werte(PASST_IN_DIE_BREITE));
});

test('Einstellungen: Person hinzufügen, umbenennen, „ich bin“ und entfernen', async () => {
  const { seite } = edge;
  await seite.tippe('nav.leiste button:last-child');
  assert.equal(await seite.text('h1'), 'Einstellungen');

  await seite.fuelle('#person-name', 'Carla');
  await seite.tippe('#person-hinzufuegen');
  await seite.warte('document.querySelectorAll("#personen li").length === 3');

  await seite.fuelle('#personen li:nth-child(2) input', 'Benjamin');
  await seite.warte('[...document.querySelectorAll("#personen input")].map((e) => e.value).join() === "Anna,Benjamin,Carla"');

  await seite.werte('(() => { const s = document.querySelector("#ich-bin"); s.selectedIndex = 1; s.dispatchEvent(new Event("change")); })()');
  await seite.warte('document.querySelector("#ich-bin").selectedOptions[0].textContent === "Anna"');

  await seite.tippe('[aria-label="Carla entfernen"]');
  await seite.warte('document.querySelectorAll("#personen li").length === 2');
  assert.ok(await seite.werte(PASST_IN_DIE_BREITE));
});

test('zweite Reise mit Person aus früherer Reise; Auswahl bleibt nach dem Neuladen', async () => {
  const { seite } = edge;
  await seite.tippe('#neue-reise');
  assert.equal(await seite.text('h1'), 'Neue Reise');
  await seite.fuelle('#reise-name', 'Wien <img src=x onerror=alert(1)>');
  await seite.tippe('#fruehere-personen .chip');
  await seite.fuelle('#person-name', 'Dora');
  await seite.tippe('#reise-anlegen');

  await seite.warteAufElement('#reise-wahl');
  assert.equal(await seite.werte('document.querySelector("#reise-wahl").selectedOptions[0].textContent'), 'Wien <img src=x onerror=alert(1)>');
  assert.equal(await seite.werte('document.querySelectorAll("img").length'), 0);

  await seite.neuLaden();
  await seite.warteAufElement('#reise-wahl');
  assert.equal(await seite.werte('document.querySelector("#reise-wahl").options.length'), 2);
  await seite.tippe('nav.leiste button:last-child');
  await seite.warte('[...document.querySelectorAll("#personen input")].map((e) => e.value).join() === "Anna,Dora"');
  assert.deepEqual(seite.konsolenfehler, []);
});
