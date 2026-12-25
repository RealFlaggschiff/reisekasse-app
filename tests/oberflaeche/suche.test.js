// @ts-check
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { starteEdge } from './edge.js';
import { chipTippen, reiseAnlegen } from './hilfen.js';
import { starteServer } from '../../werkzeuge/server.js';

/** @type {Awaited<ReturnType<typeof starteEdge>>} */
let edge;
/** @type {Awaited<ReturnType<typeof starteServer>>} */
let server;

before(async () => {
  server = await starteServer();
  edge = await starteEdge();
  const { seite } = edge;
  await seite.oeffne(server.url);
  await reiseAnlegen(seite, 'Alpen', ['Anna', 'Ben', 'Jürgen']);
  for (const [betrag, text, zahler] of [['90', 'Skipass', 'Anna'], ['36,60', 'Käsefondue', 'Ben'], ['150', 'Hütte', 'Jürgen']]) {
    await seite.tippe('#neue-ausgabe');
    await seite.fuelle('#betrag', betrag);
    await seite.fuelle('#beschreibung', text);
    await chipTippen(seite, '#bezahlt-von', zahler);
    await seite.tippe('#speichern');
    await seite.warteAufElement('#ausgaben');
  }
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

const TITEL = '[...document.querySelectorAll("#ausgaben .buchung-text .titel")].map((e) => e.innerText.trim())';

test('ohne Suche: Lupe neben der Überschrift, kein Suchfeld', async () => {
  const { seite } = edge;
  assert.equal(await seite.werte('document.querySelector("#suche")'), null);
  assert.equal(await seite.werte('document.querySelector(".kopf #suche-oeffnen") !== null'), true);
});

test('Lupe öffnet das Suchfeld; Tippen filtert, zeigt Treffer mit Summe und markiert sie', async () => {
  const { seite } = edge;
  await seite.tippe('#suche-oeffnen');
  await seite.warteAufElement('#suche');
  assert.equal(await seite.werte('document.activeElement?.id'), 'suche');
  assert.equal(await seite.werte('document.querySelector("#gesamt")'), null, 'Kennzahlen weichen der Suche');

  await seite.fuelle('#suche', 'FONDUE');
  await seite.warte(`${TITEL}.length === 1`);
  assert.deepEqual(await seite.werte(TITEL), ['Käsefondue']);
  assert.equal(await seite.text('#suche-treffer'), '1 Treffer · 36,60 €');
  assert.deepEqual(await seite.texte('#ausgaben mark'), ['fondue']);

  await seite.fuelle('#suche', 'jurgen');
  await seite.warte(`${TITEL}.length === 3`);
  assert.equal(await seite.text('#suche-treffer'), '3 Treffer · 276,60 €');

  await seite.fuelle('#suche', 'hutte');
  await seite.warte(`${TITEL}.length === 1`);
  assert.deepEqual(await seite.werte(TITEL), ['Hütte'], 'Umlaute egal');

  await seite.fuelle('#suche', 'xyz');
  await seite.warte(`${TITEL}.length === 0`);
  assert.equal(await seite.text('#suche-treffer'), 'Keine Treffer für „xyz“.');
});

test('die Suche bleibt beim Ansehen einer Ausgabe erhalten; „Fertig“ schließt sie', async () => {
  const { seite } = edge;
  await seite.fuelle('#suche', 'skipass');
  await seite.warte(`${TITEL}.length === 1`);
  await seite.tippe('#ausgaben .buchung');
  await seite.warteAufText('h1', 'Ausgabe bearbeiten');
  await seite.werte('history.back()');
  await seite.warteAufElement('#suche');
  assert.equal(await seite.werte('document.querySelector("#suche").value'), 'skipass');
  assert.deepEqual(await seite.werte(TITEL), ['Skipass']);

  await seite.tippe('#suche-schliessen');
  await seite.warteAufElement('#gesamt');
  assert.equal(await seite.werte('document.querySelector("#suche")'), null);
  assert.equal((await seite.werte(TITEL)).length, 3);
  assert.deepEqual(seite.konsolenfehler, []);
});
