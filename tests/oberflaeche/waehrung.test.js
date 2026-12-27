// @ts-check
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { starteEdge } from './edge.js';
import { setTimeout as pause } from 'node:timers/promises';
import { reiseAnlegen, waehrungWaehlen } from './hilfen.js';
import { starteServer } from '../../werkzeuge/server.js';

/** @type {Awaited<ReturnType<typeof starteEdge>>} */
let edge;
/** @type {Awaited<ReturnType<typeof starteServer>>} */
let server;

before(async () => {
  server = await starteServer();
  edge = await starteEdge();
  const { seite } = edge;
  await seite.kurseErsetzen((url) => {
    const datum = /date=(\d{4}-\d{2}-\d{2})/.exec(url)?.[1] ?? '';
    if (url.includes('/EUR/THB')) return { status: 200, json: { date: datum, base: 'EUR', quote: 'THB', rate: 36.608 } };
    // Ein langsamer Dienst, um Tippen während des Abrufs zu prüfen.
    if (url.includes('/EUR/CHF')) return pause(1500).then(() => ({ status: 200, json: { date: datum, base: 'EUR', quote: 'CHF', rate: 0.9 } }));
    return { status: 503, json: { status: 503, message: 'down' } };
  });
  await seite.oeffne(server.url);
  await reiseAnlegen(seite, 'Bangkok', ['Anna', 'Ben']);
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

const ZEILEN = '[...document.querySelectorAll("#ausgaben .buchung")].map((e) => e.innerText.replace(/\\s+/g, " ").replace(/\\b\\d{2}:\\d{2} · /, "").trim())';

test('Fremdwährung: Kurs wird geholt, angezeigt und umgerechnet gespeichert', async () => {
  const { seite } = edge;
  await seite.tippe('#neue-ausgabe');
  await seite.warteAufElement('#waehrung');
  assert.equal(await seite.werte('document.querySelector("#waehrung").value'), 'EUR');
  assert.equal(await seite.werte('document.querySelector("#kurszeile").hidden'), true, 'in der Basiswährung keine Kurszeile');
  await waehrungWaehlen(seite, '#waehrung', 'THB');
  await seite.warte('document.querySelector("#kurs-info")?.innerText.includes("36,608")');
  assert.match(await seite.text('#kurs-info'), /^1 EUR = 36,608 THB · EZB, \d{2}\.\d{2}\.\d{4}$/);
  assert.match(seite.kursAnfragen[0] ?? '', /^https:\/\/api\.frankfurter\.dev\/v2\/rate\/EUR\/THB\?date=\d{4}-\d{2}-\d{2}&providers=ecb$/);

  await seite.fuelle('#betrag', '1200');
  assert.equal(await seite.text('#umgerechnet'), '= 32,78 €');
  assert.equal(await seite.text('#vorschau'), 'Je Person 16,39 €');
  await seite.fuelle('#beschreibung', 'Tuk-Tuk');
  await seite.tippe('#speichern');
  await seite.warteAufElement('#ausgaben');
  assert.deepEqual(await seite.werte(ZEILEN), ['🚕 Tuk-Tuk Anna · für alle 1.200,00 ฿ 32,78 €']);
  assert.equal(await seite.text('#gesamt'), '32,78 €');
});

test('die Währung bleibt vorbelegt, der Kurs lässt sich von Hand ändern', async () => {
  const { seite } = edge;
  await seite.tippe('#neue-ausgabe');
  await seite.warteAufElement('#waehrung');
  assert.equal(await seite.werte('document.querySelector("#waehrung").value'), 'THB');
  await seite.warte('document.querySelector("#kurs-info")?.innerText.includes("36,608")');
  await seite.tippe('#kurs-aendern');
  assert.equal(await seite.werte('document.querySelector("#kurs").value'), '36,608');
  await seite.fuelle('#kurs', '40');
  await seite.fuelle('#betrag', '400');
  assert.equal(await seite.text('#umgerechnet'), '= 10,00 €');
  await seite.fuelle('#beschreibung', 'Massage');
  await seite.tippe('#speichern');
  await seite.warte(`${ZEILEN}.length === 2`);
  assert.equal((await seite.werte(ZEILEN))[0], '🎟️ Massage Anna · für alle 400,00 ฿ 10,00 €');
});

test('Kursdienst gestört: verständliche Meldung, ohne Kurs kein Speichern', async () => {
  const { seite } = edge;
  await seite.tippe('#neue-ausgabe');
  await seite.warteAufElement('#waehrung');
  await waehrungWaehlen(seite, '#waehrung', 'USD');
  await seite.warteAufElement('#kurs');
  assert.match(await seite.text('#kurs-info'), /Störung/);
  await seite.fuelle('#betrag', '10');
  await seite.tippe('#speichern');
  assert.match(await seite.text('#fehler'), /Kurs fehlt/);
  await seite.fuelle('#kurs', '1,25');
  assert.equal(await seite.text('#umgerechnet'), '= 8,00 €');
  await seite.tippe('#speichern');
  await seite.warte(`${ZEILEN}.length === 3`);
  assert.match((await seite.werte(ZEILEN))[0], /10,00 \$ 8,00 €/);
});

test('bearbeiten zeigt den gespeicherten Kurs und fragt nicht neu', async () => {
  const { seite } = edge;
  const anfragen = seite.kursAnfragen.length;
  await seite.tippe('#ausgaben li:last-child .buchung');
  await seite.warteAufText('h1', 'Ausgabe bearbeiten');
  assert.equal(await seite.werte('document.querySelector("#betrag").value'), '1200,00');
  assert.match(await seite.text('#kurs-info'), /^1 EUR = 36,608 THB · mit der Ausgabe gespeichert$/);
  assert.equal(seite.kursAnfragen.length, anfragen);
  await seite.tippe('#zurueck');
  await seite.warteAufElement('#ausgaben');
  // Die nachgestellte Störung (503) protokolliert der Browser selbst; jeder andere Fehler zählt.
  assert.deepEqual(seite.konsolenfehler.filter((f) => !/status of 503/.test(f)), []);
  assert.equal(seite.konsolenfehler.length, 1);
});

test('bearbeiten: neues Datum oder kurzer Währungswechsel behalten den gespeicherten Kurs', async () => {
  const { seite } = edge;
  const anfragen = seite.kursAnfragen.length;
  await seite.tippe('#ausgaben li:nth-child(2) .buchung');
  await seite.warteAufText('h1', 'Ausgabe bearbeiten');
  assert.equal(await seite.text('#kurs-info'), '1 EUR = 40 THB · mit der Ausgabe gespeichert');
  await seite.werte('(() => { const d = document.querySelector("#datum"); d.value = "2026-11-02"; d.dispatchEvent(new Event("change", { bubbles: true })); })()');
  await waehrungWaehlen(seite, '#waehrung', 'USD');
  await waehrungWaehlen(seite, '#waehrung', 'THB');
  assert.equal(await seite.text('#kurs-info'), '1 EUR = 40 THB · mit der Ausgabe gespeichert');
  assert.equal(await seite.text('#umgerechnet'), '= 10,00 €');
  assert.equal(seite.kursAnfragen.filter((u) => u.includes('/EUR/THB')).length, seite.kursAnfragen.slice(0, anfragen).filter((u) => u.includes('/EUR/THB')).length, 'kein neuer THB-Abruf');

  await seite.tippe('#kurs-holen');
  await seite.warte('document.querySelector("#kurs-info")?.innerText.includes("36,608")');
  assert.match(seite.kursAnfragen.at(-1) ?? '', /EUR\/THB\?date=2026-11-02&providers=ecb$/);
  await seite.tippe('#zurueck');
  await seite.warteAufElement('#ausgaben');
});

test('Speichern während der Kurs noch geholt wird: gesperrt, und mehrfaches Tippen bucht nur einmal', async () => {
  const { seite } = edge;
  const vorher = (await seite.werte(ZEILEN)).length;
  await seite.tippe('#neue-ausgabe');
  await seite.warteAufElement('#waehrung');
  await waehrungWaehlen(seite, '#waehrung', 'CHF');
  await seite.fuelle('#betrag', '9');
  await seite.fuelle('#beschreibung', 'Fondue');
  await seite.werte('(() => { const k = document.querySelector("#speichern"); k.click(); k.click(); k.click(); })()');
  assert.equal(await seite.werte('document.querySelector("#speichern").disabled'), true);
  assert.equal(await seite.text('#speichern'), 'Kurs wird geholt …');
  await seite.warteAufElement('#ausgaben');
  await pause(300);
  const zeilen = await seite.werte(ZEILEN);
  assert.equal(zeilen.length, vorher + 1);
  assert.equal(zeilen[0], '📦 Fondue Anna · für alle 9,00 CHF 10,00 €');
});

test('Einstellungen: Währungen der Reise; benutzte lassen sich nicht entfernen, neue schon', async () => {
  const { seite } = edge;
  await seite.tippe('nav.leiste button:last-child');
  await seite.warteAufText('h1', 'Einstellungen');
  assert.match(await seite.text('#einstellungen-liste'), /Weitere Währungen\s+THB, USD, CHF/);
  await seite.werte(`location.hash = 'einstellungen/waehrungen'`);
  await seite.warteAufElement('#reise-waehrungen');
  assert.deepEqual(await seite.texte('#reise-waehrungen .waehrung-code'), ['THB', 'USD', 'CHF']);
  await waehrungWaehlen(seite, '#waehrung-neu', 'JPY');
  await seite.warte('document.querySelectorAll("#reise-waehrungen li").length === 4');
  await seite.tippe('[aria-label="THB entfernen"]');
  assert.match(await seite.text('.fehler'), /kommt in Ausgaben vor/);
  await seite.tippe('[aria-label="JPY entfernen"]');
  await seite.warte('document.querySelectorAll("#reise-waehrungen li").length === 3');
  assert.ok(await seite.werte('document.documentElement.scrollWidth <= innerWidth'));
});

test('fester Kurs der Reise gilt beim Erfassen, ohne Abruf', async () => {
  const { seite } = edge;
  await seite.fuelle('[aria-label="Fester Kurs für USD"]', '1,2');
  await seite.warte('document.querySelector(\'[aria-label="Fester Kurs für USD"]\').value === "1,2"');
  await seite.tippe('nav.leiste button:first-child');
  const anfragen = seite.kursAnfragen.length;
  await seite.tippe('#neue-ausgabe');
  await seite.warteAufElement('#waehrung');
  await seite.tippe('#waehrung');
  assert.equal(await seite.text('#waehrung-suche .leise'), 'Währungen der Reise');
  assert.deepEqual(await seite.werte('[...document.querySelectorAll("#waehrung-suche button")].slice(0, 4).map((k) => k.dataset.code)'), ['EUR', 'THB', 'USD', 'CHF']);
  await seite.tippe('#waehrung');
  await waehrungWaehlen(seite, '#waehrung', 'USD');
  await seite.warteAufText('#kurs-info', '1 EUR = 1,2 USD · fester Kurs der Reise');
  await seite.fuelle('#betrag', '12');
  assert.equal(await seite.text('#umgerechnet'), '= 10,00 €');
  await seite.fuelle('#beschreibung', 'Taxi');
  await seite.tippe('#speichern');
  await seite.warteAufElement('#ausgaben');
  assert.equal((await seite.werte(ZEILEN))[0], '🚕 Taxi Anna · für alle 12,00 $ 10,00 €');
  assert.equal(seite.kursAnfragen.length, anfragen, 'kein Abruf für USD');
  assert.deepEqual(seite.konsolenfehler.filter((f) => !/status of 503/.test(f)), []);
});

test('Währung suchen: klappt unter dem Betrag auf, findet nach Land, markiert, Enter nimmt den ersten Treffer', async () => {
  const { seite } = edge;
  const offen = () => seite.werte('!document.querySelector("#waehrung-suche").hidden');
  await seite.tippe('#neue-ausgabe');
  await seite.warteAufElement('#waehrung');
  await seite.fuelle('#betrag', '12');
  assert.equal(await offen(), false);
  await seite.tippe('#waehrung');
  assert.equal(await offen(), true);
  assert.equal(await seite.werte('document.activeElement.id'), 'waehrung-begriff');
  assert.equal(await seite.werte('document.querySelector("#waehrung").getAttribute("aria-expanded")'), 'true');

  await seite.fuelle('#waehrung-begriff', 'Thailand');
  assert.deepEqual(await seite.werte('[...document.querySelectorAll("#waehrung-suche button")].map((k) => k.dataset.code)'), ['THB']);
  await seite.fuelle('#waehrung-begriff', 'baht');
  assert.equal(await seite.text('#waehrung-suche mark'), 'Baht');
  await seite.fuelle('#waehrung-begriff', 'xyz');
  assert.match(await seite.text('#waehrung-suche'), /Keine Währung gefunden/);
  const enter = '(() => { document.querySelector("#waehrung-begriff").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); })()';
  await seite.werte(enter);
  assert.equal(await offen(), true, 'ohne Treffer bleibt die Suche offen');

  await seite.fuelle('#waehrung-begriff', 'thb');
  await seite.werte(enter);
  assert.equal(await offen(), false);
  assert.equal(await seite.werte('document.querySelector("#waehrung").value'), 'THB');
  assert.equal(await seite.werte('document.querySelector("#betrag").value'), '12', 'der Betrag bleibt stehen');
  assert.equal(await seite.text('h1'), 'Neue Ausgabe', 'Enter speichert nicht');
  await seite.tippe('#zurueck');
  await seite.warteAufElement('#ausgaben');
});

test('dieselbe Währung noch einmal wählen lässt den eigenen Kurs stehen', async () => {
  const { seite } = edge;
  await seite.tippe('#neue-ausgabe');
  await seite.warteAufElement('#waehrung');
  await waehrungWaehlen(seite, '#waehrung', 'USD');
  await seite.fuelle('#betrag', '12');
  await seite.tippe('#kurs-aendern');
  await seite.fuelle('#kurs', '2');
  assert.equal(await seite.text('#umgerechnet'), '= 6,00 €');
  await waehrungWaehlen(seite, '#waehrung', 'USD');
  assert.equal(await seite.text('#umgerechnet'), '= 6,00 €');
  assert.equal(await seite.werte('document.querySelector("#kurs").value'), '2');
  await waehrungWaehlen(seite, '#waehrung', 'EUR');
  assert.equal(await seite.werte('document.querySelector("#kurszeile").hidden'), true, 'eine andere Währung wirkt weiter');
  await seite.tippe('#zurueck');
  await seite.warteAufElement('#ausgaben');
});

test('neue Reise: Basiswährung über die Suche wählen', async () => {
  const { seite } = edge;
  await seite.werte('location.hash = "reise-neu"');
  await seite.warteAufText('h1', 'Neue Reise');
  await waehrungWaehlen(seite, '#reise-waehrung', 'CZK');
  assert.equal(await seite.text('#reise-waehrung'), 'CZK – Tschechische Krone');
  await seite.fuelle('#reise-name', 'Prag');
  await seite.fuelle('#person-name', 'Anna');
  await seite.tippe('#reise-anlegen');
  await seite.warteAufElement('#neue-ausgabe');
  assert.match(await seite.text('#gesamt'), /CZK$/);
});
