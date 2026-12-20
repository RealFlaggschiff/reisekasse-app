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
  await reiseAnlegen(seite, 'Rom', ['Anna', 'Ben', 'Carla']);
  await seite.tippe('#neue-ausgabe');
  await seite.fuelle('#betrag', '30');
  await seite.fuelle('#beschreibung', 'Hotel');
  await seite.tippe('#speichern');
  await seite.warteAufElement('#ausgaben');
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

const SALDEN = '[...document.querySelectorAll("#salden li")].map((e) => e.innerText.replace(/\\s+/g, " ").trim())';

test('Saldo zeigt Plus und Minus und schlägt Überweisungen vor', async () => {
  const { seite } = edge;
  await seite.tippe('nav.leiste button:nth-child(2)');
  assert.equal(await seite.text('h1'), 'Saldo');
  assert.deepEqual(await seite.werte(SALDEN), ['Anna +20,00 €', 'Ben -10,00 €', 'Carla -10,00 €']);
  assert.deepEqual(
    await seite.werte('[...document.querySelectorAll(".ueberweisung .kopf")].map((e) => e.innerText.replace(/\\s+/g, " ").trim())'),
    ['Ben → Anna 10,00 €', 'Carla → Anna 10,00 €'],
  );
  assert.match(await seite.text('h2'), /2 Überweisungen/);
});

test('„Als bezahlt erfassen“ fragt nach und gleicht dann aus', async () => {
  const { seite } = edge;
  await seite.tippe('.ueberweisung .bezahlt');
  assert.match(await seite.text('.ueberweisung .bezahlt'), /Hat Ben überwiesen/);
  await seite.tippe('.ueberweisung .bezahlt');
  await seite.warte('document.querySelectorAll(".ueberweisung").length === 1');
  assert.match(await seite.text('.meldung'), /Zahlung von Ben an Anna erfasst/);
  assert.deepEqual(await seite.werte(SALDEN), ['Anna +10,00 €', 'Ben 0,00 €', 'Carla -10,00 €']);

  await seite.tippe('.ueberweisung .bezahlt');
  await seite.tippe('.ueberweisung .bezahlt');
  await seite.warteAufElement('#quitt');
  assert.deepEqual(await seite.werte(SALDEN), ['Anna 0,00 €', 'Ben 0,00 €', 'Carla 0,00 €']);
});

test('Zahlungen stehen in der Liste, zählen aber nicht zur Gesamtsumme', async () => {
  const { seite } = edge;
  await seite.tippe('nav.leiste button:nth-child(1)');
  await seite.warteAufElement('#ausgaben');
  assert.equal(await seite.text('#gesamt'), '30,00 €');
  const zeilen = await seite.werte('[...document.querySelectorAll("#ausgaben .buchung")].map((e) => e.innerText.replace(/\\s+/g, " ").trim())');
  assert.deepEqual(zeilen.slice(0, 2).sort(), ['Zahlung Ben → Anna 10,00 €', 'Zahlung Carla → Anna 10,00 €']);

  await seite.tippe('#ausgaben .buchung.zahlung');
  assert.equal(await seite.text('h1'), 'Zahlung bearbeiten');
  await chipTippen(seite, '#fuer', 'Carla');
  await seite.warte('[...document.querySelectorAll("#fuer .chip[aria-pressed=true]")].length === 1');
  await seite.tippe('.kopf .link');
  await seite.warteAufElement('#ausgaben');
  assert.deepEqual(seite.konsolenfehler, []);
});

test('Abrechnung teilen übergibt den Text an den Teilen-Dialog', async () => {
  const { seite } = edge;
  await seite.werte(`Object.defineProperty(navigator, 'share', { configurable: true, value: async (daten) => { window.geteilt = daten; } })`);
  await seite.tippe('nav.leiste button:nth-child(2)');
  await seite.tippe('#teilen');
  await seite.warte('window.geteilt !== undefined');
  const daten = await seite.werte('window.geteilt');
  assert.equal(daten.title, 'Reisekasse: Rom');
  assert.match(daten.text, /^Reisekasse: Rom\nGesamt: 30,00\s€ \(1 Ausgabe\)/);
  assert.match(daten.text, /Alle sind quitt\./);
  assert.match(daten.text, /Zahlungen\n/);
});

test('ohne Teilen-Dialog landet die Abrechnung in der Zwischenablage', async () => {
  const { seite } = edge;
  await seite.werte(`(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.kopiert = t; } } });
  })()`);
  await seite.tippe('#teilen');
  await seite.warte('window.kopiert !== undefined');
  assert.match(await seite.text('#teilen-status'), /kopiert/);
  assert.match(await seite.werte('window.kopiert'), /^Reisekasse: Rom/);
  assert.deepEqual(seite.konsolenfehler, []);
});
