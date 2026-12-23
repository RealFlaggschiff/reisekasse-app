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
  await seite.warteAufText('h1', 'Saldo');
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
  const zeilen = await seite.werte('[...document.querySelectorAll("#ausgaben .buchung")].map((e) => e.innerText.replace(/\\s+/g, " ").replace(/\\b\\d{2}:\\d{2} · /, "").trim())');
  assert.deepEqual(zeilen.slice(0, 2).sort(), ['⇄ Zahlung Ben → Anna 10,00 €', '⇄ Zahlung Carla → Anna 10,00 €']);

  await seite.tippe('#ausgaben .buchung.zahlung');
  await seite.warteAufText('h1', 'Zahlung bearbeiten');
  assert.equal(await seite.werte('document.querySelector("#kategorie") === null'), true, 'Zahlungen haben keine Kategorie');
  await chipTippen(seite, '#fuer', 'Carla');
  await seite.warte('[...document.querySelectorAll("#fuer .chip[aria-pressed=true]")].length === 1');
  await seite.tippe('.kopf .link');
  await seite.warteAufElement('#ausgaben');
  assert.deepEqual(seite.konsolenfehler, []);
});

test('Abrechnung teilen: kurz ist vorgewählt, mit allen Ausgaben auf Wunsch', async () => {
  const { seite } = edge;
  await seite.werte(`Object.defineProperty(navigator, 'share', { configurable: true, value: async (daten) => { window.geteilt = daten; } })`);
  await seite.tippe('nav.leiste button:nth-child(2)');
  assert.deepEqual(await gewaehlt(seite, '#teilen-umfang'), ['Kurz']);
  await seite.tippe('#teilen');
  await seite.warte('window.geteilt !== undefined');
  const kurz = await seite.werte('window.geteilt');
  assert.equal(kurz.title, 'Reisekasse: Rom');
  assert.match(kurz.text, /^Reisekasse: Rom\nGesamt: 30,00\s€ \(1 Ausgabe\)/);
  assert.match(kurz.text, /Alle sind quitt\.$/);

  await seite.werte('window.geteilt = undefined');
  await chipTippen(seite, '#teilen-umfang', 'Mit allen Ausgaben');
  assert.deepEqual(await gewaehlt(seite, '#teilen-umfang'), ['Mit allen Ausgaben']);
  await seite.tippe('#teilen');
  await seite.warte('window.geteilt !== undefined');
  const ausfuehrlich = await seite.werte('window.geteilt');
  assert.match(ausfuehrlich.text, /\nAnna\nBezahlt: 30,00\s€\n• \d{2}\.\d{2}\.\d{4} \d{2}:\d{2} Hotel: 30,00\s€\n/);
  assert.match(ausfuehrlich.text, /\nZahlungen: -20,00\s€\n/);
});

test('„Per Mail“ öffnet eine Mail mit Betreff und Zeilenumbrüchen, passend zur gewählten Fassung', async () => {
  const { seite } = edge;
  const mail = async () => {
    const adresse = await seite.werte('document.querySelector("#per-mail").getAttribute("href")');
    const [, betreff = '', text = ''] = /^mailto:\?subject=([^&]*)&body=([^&]*)$/.exec(adresse) ?? [];
    return { betreff: decodeURIComponent(betreff), text: decodeURIComponent(text) };
  };
  const ausfuehrlich = await mail();
  assert.equal(ausfuehrlich.betreff, 'Reisekasse: Rom');
  assert.match(ausfuehrlich.text, /\r\nAnna\r\nBezahlt: 30,00\s€\r\n/);
  await chipTippen(seite, '#teilen-umfang', 'Kurz');
  const kurz = await mail();
  assert.match(kurz.text, /^Reisekasse: Rom\r\nGesamt: 30,00\s€ \(1 Ausgabe\)\r\n/);
  assert.doesNotMatch(kurz.text, /Bezahlt:/);
  assert.doesNotMatch(kurz.text, /[^\r]\n/, 'jeder Umbruch als CR LF, wie es mailto verlangt');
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

test('Saldo je Person nachvollziehen: Antippen zeigt Bezahlt, Verbraucht, Zahlungen und die Rechnung', async () => {
  const { seite } = edge;
  await seite.tippe('#salden li:first-child button');
  await seite.warteAufText('h1', 'Saldo von Anna');
  const zeilen = (/** @type {string} */ s) => seite.werte(`[...document.querySelectorAll(${JSON.stringify(s)})].map((e) => e.innerText.replace(/\\s+/g, " ").replace(/^.*?\\d{2}:\\d{2} · /, "").trim())`);
  assert.deepEqual(await zeilen('#rechnung .zeile-rechnung'), ['Bezahlt +30,00 €', 'Verbraucht -10,00 €', 'Zahlungen -20,00 €', 'Saldo 0,00 €']);
  assert.deepEqual(await seite.texte('#bezahlt .titel:first-child'), ['Hotel']);
  assert.equal(await seite.werte('document.querySelectorAll("#verbraucht li").length'), 1);
  assert.match(await seite.text('#verbraucht .unterzeile'), /Anteil an 30,00\s€ für 3$/);
  assert.deepEqual((await seite.texte('#zahlungen .titel:first-child')).sort(), ['von Ben', 'von Carla']);
  assert.ok(await seite.werte('document.documentElement.scrollWidth <= innerWidth'));

  await seite.tippe('#zu-saldo');
  await seite.warteAufText('h1', 'Saldo');
  assert.deepEqual(await seite.werte(SALDEN), ['Anna 0,00 €', 'Ben 0,00 €', 'Carla 0,00 €']);
  assert.deepEqual(seite.konsolenfehler, []);
});
