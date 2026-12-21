// @ts-check
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { starteEdge } from './edge.js';
import { reiseAnlegen } from './hilfen.js';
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
  await reiseAnlegen(seite, 'Rom', ['Anna', 'Ben']);
  for (const [betrag, text] of [['30', 'Hotel'], ['18', 'Pizza']]) {
    await seite.tippe('#neue-ausgabe');
    await seite.fuelle('#betrag', betrag);
    await seite.fuelle('#beschreibung', text);
    await seite.tippe('#speichern');
    await seite.warteAufElement('#ausgaben');
  }
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

const TITEL = '[...document.querySelectorAll("#ausgaben .buchung-text .titel")].map((e) => e.innerText.trim())';

async function pizzaLoeschen() {
  const { seite } = edge;
  await seite.tippe('#ausgaben .buchung');
  await seite.warteAufText('h1', 'Ausgabe bearbeiten');
  await seite.tippe('#loeschen');
  await seite.tippe('#loeschen');
  await seite.warteAufElement('#rueckgaengig');
}

test('nach dem Löschen steht unten „Pizza gelöscht · Rückgängig“; Antippen holt die Ausgabe zurück', async () => {
  const { seite } = edge;
  await pizzaLoeschen();
  assert.deepEqual(await seite.werte(TITEL), ['Hotel']);
  assert.equal(await seite.text('#gesamt'), '30,00 €');
  assert.match(await seite.text('#rueckgaengig'), /^Pizza gelöscht\s*Rückgängig$/);
  assert.equal(await seite.werte('document.querySelector("#rueckgaengig").closest(".fuss") !== null'), true, 'unten über „+ Ausgabe“');

  await seite.tippe('#rueckgaengig button');
  await seite.warte(`${TITEL}.length === 2`);
  assert.deepEqual(await seite.werte(TITEL), ['Pizza', 'Hotel']);
  assert.equal(await seite.text('#gesamt'), '48,00 €');
  assert.match(await seite.text('.meldung'), /Pizza ist wieder da/);
  assert.equal(await seite.werte('document.querySelector("#rueckgaengig")'), null);
  assert.deepEqual(seite.konsolenfehler, []);
});

test('die Leiste verschwindet nach einigen Sekunden und beim Wechsel der Ansicht', async () => {
  const { seite } = edge;
  await pizzaLoeschen();
  await seite.warte('document.querySelector("#rueckgaengig") === null', 9000);
  assert.deepEqual(await seite.werte(TITEL), ['Hotel']);

  await seite.tippe('#ausgaben .buchung');
  await seite.warteAufText('h1', 'Ausgabe bearbeiten');
  await seite.tippe('#loeschen');
  await seite.tippe('#loeschen');
  await seite.warteAufElement('#rueckgaengig');
  await seite.tippe('nav.leiste button:nth-child(2)');
  await seite.warteAufText('h1', 'Saldo');
  assert.equal(await seite.werte('document.querySelector("#rueckgaengig")'), null);
});
