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
  await seite.warteAufText('h1', 'Einstellungen');
  await seite.werte(`location.hash = 'einstellungen/personen'`);

  await seite.fuelle('#person-name', 'Carla');
  await seite.tippe('#person-hinzufuegen');
  await seite.warte('document.querySelectorAll("#personen li").length === 3');

  await seite.fuelle('#personen li:nth-child(2) input', 'Benjamin');
  await seite.warte('[...document.querySelectorAll("#personen input")].map((e) => e.value).join() === "Anna,Benjamin,Carla"');

  await seite.werte(`location.hash = 'einstellungen/ich-bin'`);
  await seite.warteAufElement('#ich-bin');
  await seite.werte('(() => { const s = document.querySelector("#ich-bin"); s.selectedIndex = 1; s.dispatchEvent(new Event("change")); })()');
  await seite.warte('document.querySelector("#ich-bin").selectedOptions[0].textContent === "Anna"');

  await seite.werte(`location.hash = 'einstellungen/personen'`);
  await seite.tippe('[aria-label="Carla entfernen"]');
  await seite.warte('document.querySelectorAll("#personen li").length === 2');
  assert.ok(await seite.werte(PASST_IN_DIE_BREITE));
});

test('zweite Reise über die Reisenübersicht, mit Person aus früherer Reise', async () => {
  const { seite } = edge;
  await seite.tippe('nav.leiste button:first-child');
  await seite.warteAufElement('#zurueck');
  await seite.tippe('#zurueck');
  await seite.warteAufText('h1', 'Reisen');
  await seite.tippe('#neue-reise');
  await seite.warteAufText('h1', 'Neue Reise');
  await seite.fuelle('#reise-name', 'Wien <img src=x onerror=alert(1)>');
  await seite.tippe('#fruehere-personen .chip');
  await seite.fuelle('#person-name', 'Dora');
  await seite.tippe('#reise-anlegen');

  await seite.warteAufText('#reise-titel', 'Wien <img src=x onerror=alert(1)>');
  assert.equal(await seite.werte('document.querySelectorAll("img").length'), 0);
  await seite.tippe('nav.leiste button:last-child');
  await seite.warte(`document.querySelector('#einstellungen-liste')?.textContent.includes('Anna, Dora')`);
  assert.equal(await seite.werte('document.querySelector("#reisen")'), null, 'Reisenliste gehört nicht mehr in die Einstellungen');
});

test('Reisenübersicht: neueste oben, mit Personen und Summe; Antippen wechselt die Reise, auch nach dem Neuladen', async () => {
  const { seite } = edge;
  await seite.neuLaden();
  await seite.warteAufText('h1', 'Einstellungen');
  await seite.tippe('nav.leiste button:first-child');
  await seite.warteAufText('#reise-titel', 'Wien <img src=x onerror=alert(1)>');
  await seite.tippe('#zurueck');
  await seite.warteAufText('h1', 'Reisen');
  assert.deepEqual(await seite.texte('#reisen-liste .reise-name'), ['Wien <img src=x onerror=alert(1)>', 'Thailand 2027']);
  assert.deepEqual(await seite.texte('#reisen-liste .reise-info'), ['Noch keine Ausgaben · 2 Personen', 'Noch keine Ausgaben · 2 Personen']);
  assert.deepEqual(await seite.texte('#reisen-liste .reise-summe'), ['0,00\u00a0€', '0,00\u00a0€']);
  assert.ok(await seite.werte(PASST_IN_DIE_BREITE));

  await seite.tippe('#reisen-liste li:nth-child(2) button');
  await seite.warteAufText('#reise-titel', 'Thailand 2027');
  await seite.neuLaden();
  await seite.warteAufText('#reise-titel', 'Thailand 2027');
  assert.deepEqual(seite.konsolenfehler, []);
});
