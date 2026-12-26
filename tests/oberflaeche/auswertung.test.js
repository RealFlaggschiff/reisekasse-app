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
  await edge.seite.oeffne(server.url);
  await reiseAnlegen(edge.seite, 'Alpen', ['Anna', 'Ben']);
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

const PASST_IN_DIE_BREITE = 'document.documentElement.scrollWidth <= innerWidth';
/** @param {string} s */
const ohneLuecken = (s) => s.replace(/[\s\u00a0\u202f]+/g, ' ').trim();

/**
 * Erfasst eine Ausgabe über die Oberfläche.
 * @param {import('./edge.js').Seite} seite
 * @param {{ betrag: string, beschreibung: string, datum: string, nurFuer?: string }} a
 */
async function ausgabe(seite, a) {
  await seite.tippe('#neue-ausgabe');
  await seite.fuelle('#betrag', a.betrag);
  await seite.fuelle('#beschreibung', a.beschreibung);
  await seite.werte(`(() => { const d = document.querySelector('#datum'); d.value = '${a.datum}'; d.dispatchEvent(new Event('change')); })()`);
  if (a.nurFuer) {
    await seite.tippe('#fuer-keiner');
    await chipTippen(seite, '#fuer', a.nurFuer);
  }
  await seite.tippe('#speichern');
  await seite.warteAufElement('#ausgaben');
}

/** @param {import('./edge.js').Seite} seite */
async function zurAuswertung(seite) {
  await seite.tippe('nav.leiste button:nth-child(3)');
  await seite.warteAufText('h1', 'Auswertung');
}

test('ohne Ausgaben: eigener Bereich in der Leiste mit Hinweis', async () => {
  const { seite } = edge;
  assert.deepEqual(await seite.texte('nav.leiste button'), ['Ausgaben', 'Saldo', 'Auswertung', 'Einstellungen']);
  await zurAuswertung(seite);
  assert.match(await seite.text('#auswertung-leer'), /Noch keine Ausgaben/);
  assert.equal(await seite.werte('document.querySelector("nav.leiste button:nth-child(3)").getAttribute("aria-current")'), 'page');
});

test('Kennzahlen, Kategorien mit Prozent und Balken, je Person und je Tag', async () => {
  const { seite } = edge;
  await seite.tippe('nav.leiste button:nth-child(1)');
  await seite.warteAufElement('#neue-ausgabe');
  await ausgabe(seite, { betrag: '90', beschreibung: 'Hütte', datum: '2026-12-18' });
  await zurAuswertung(seite);
  assert.equal(await seite.werte('document.querySelector("#auswertung-tage")'), null, 'bei einem Tag keine Säulen');
  await seite.tippe('nav.leiste button:nth-child(1)');
  await seite.warteAufElement('#neue-ausgabe');
  await ausgabe(seite, { betrag: '30', beschreibung: 'Pizza', datum: '2026-12-20' });
  await ausgabe(seite, { betrag: '10', beschreibung: 'Bier', datum: '2026-12-20', nurFuer: 'Ben' });
  await zurAuswertung(seite);

  assert.equal(await seite.text('#auswertung-gesamt'), '130,00 €');
  assert.equal(await seite.text('#auswertung-pro-tag'), '43,33 €');
  assert.equal(await seite.text('#auswertung-pro-person'), '65,00 €');
  assert.equal(await seite.text('#auswertung-spanne'), '3 Tage · 2 Personen');

  const kategorien = await seite.werte('[...document.querySelectorAll("#auswertung-kategorien > li > button")].map((e) => e.innerText)');
  assert.deepEqual(kategorien.map(ohneLuecken), ['🏨 Unterkunft 90,00 € 69 %', '🍽️ Essen gehen 30,00 € 23 %', '🍻 Getränke 10,00 € 8 %']);
  const breiten = await seite.werte('[...document.querySelectorAll("#auswertung-kategorien .balken")].map((e) => e.style.width)');
  assert.deepEqual(breiten, ['100%', '33.3333%', '11.1111%']);

  const personen = await seite.werte('[...document.querySelectorAll("#auswertung-personen > li")].map((e) => e.innerText)');
  assert.deepEqual(personen.map(ohneLuecken), ['Anna 60,00 € 🏨 45,00 € · 🍽️ 15,00 €', 'Ben 70,00 € 🏨 45,00 € · 🍽️ 15,00 € · 🍻 10,00 €']);

  const tage = await seite.werte('[...document.querySelectorAll("#auswertung-tage .saeule")].map((e) => e.getAttribute("aria-label"))');
  assert.deepEqual(tage.map(ohneLuecken), ['18.12.2026: 90,00 €', '19.12.2026: 0,00 €', '20.12.2026: 40,00 €']);
  assert.equal(ohneLuecken(await seite.text('#auswertung-achse')), '18.12. 20.12.');
  assert.ok(await seite.werte(PASST_IN_DIE_BREITE));
});

test('Antippen einer Kategorie zeigt ihre Ausgaben, Antippen einer Ausgabe öffnet sie', async () => {
  const { seite } = edge;
  const essen = '#auswertung-kategorien > li:nth-child(2)';
  assert.equal(await seite.werte(`document.querySelector("${essen} .kategorie-ausgaben").hidden`), true);
  await seite.tippe(`${essen} > button`);
  assert.equal(await seite.werte(`document.querySelector("${essen} > button").getAttribute("aria-expanded")`), 'true');
  const eintraege = await seite.werte(`[...document.querySelectorAll("${essen} .kategorie-ausgaben button")].map((e) => e.innerText)`);
  assert.equal(eintraege.length, 1);
  assert.match(ohneLuecken(eintraege[0]), /^Pizza .*30,00 €$/);

  await seite.tippe(`${essen} > button`);
  assert.equal(await seite.werte(`document.querySelector("${essen} .kategorie-ausgaben").hidden`), true);

  await seite.tippe(`${essen} > button`);
  await seite.tippe(`${essen} .kategorie-ausgaben button`);
  await seite.warteAufText('h1', 'Ausgabe bearbeiten');
  assert.equal(await seite.werte('document.querySelector("#beschreibung").value'), 'Pizza');
  assert.deepEqual(seite.konsolenfehler, []);
});

test('Export für Excel: Hinweis, Tabelle der offenen Reise und passt in die Breite', async () => {
  const { seite } = edge;
  await seite.werte('location.hash = "auswertung"');
  await seite.warteAufElement('#export-speichern');
  assert.match(await seite.text('#export'), /nicht verschlüsselt/);
  await seite.werte(`navigator.canShare = () => true;
    navigator.share = async ({ files }) => { window.geteilt = { name: files[0].name, typ: files[0].type, text: new TextDecoder('utf-8', { ignoreBOM: true }).decode(await files[0].arrayBuffer()) }; };`);
  await seite.tippe('#export-speichern');
  await seite.warteAufText('#export-status', 'Tabelle weitergegeben.');
  const { name, typ, text } = await seite.werte('window.geteilt');
  assert.match(name, /^reisekasse-.+\.csv$/);
  assert.equal(typ, 'text/csv');
  assert.ok(text.startsWith('\ufeffDatum;Uhrzeit;Beschreibung;'));
  assert.ok(await seite.werte('document.documentElement.scrollWidth <= innerWidth'));
  assert.deepEqual(seite.konsolenfehler, []);
});
