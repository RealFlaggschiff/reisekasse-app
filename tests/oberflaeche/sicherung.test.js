// @ts-check
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { starteEdge } from './edge.js';
import { reiseAnlegen } from './hilfen.js';
import { starteServer } from '../../werkzeuge/server.js';

/** @type {Awaited<ReturnType<typeof starteServer>>} */
let server;
/** Erstes Gerät, das die Sicherung speichert. @type {Awaited<ReturnType<typeof starteEdge>>} */
let geraetA;
/** Zweites, leeres Gerät, das sie einliest. @type {Awaited<ReturnType<typeof starteEdge>> | undefined} */
let geraetB;

before(async () => {
  server = await starteServer();
  geraetA = await starteEdge();
});
after(async () => {
  await geraetA?.beenden();
  await geraetB?.beenden();
  await server?.schliessen();
});

const PASST_IN_DIE_BREITE = 'document.documentElement.scrollWidth <= innerWidth';
const DATEINAME = /^reisekasse-sicherung-\d{4}-\d{2}-\d{2}\.json$/;

/**
 * Wählt eine Datei für „Einlesen“, als hätte man sie im Dateidialog ausgesucht.
 * @param {import('./edge.js').Seite} seite
 * @param {string} text
 */
async function dateiWaehlen(seite, text) {
  await seite.werte(`(() => {
    const feld = document.querySelector('#sicherung-datei');
    const liste = new DataTransfer();
    liste.items.add(new File([${JSON.stringify(text)}], 'sicherung.json', { type: 'application/json' }));
    feld.files = liste.files;
    feld.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
}

/** Text der Sicherung von Gerät A. */
let gesichert = '';

test('Einstellungen: Sicherung über den Teilen-Dialog speichern, mit Hinweis', async () => {
  const { seite } = geraetA;
  await seite.oeffne(server.url);
  await reiseAnlegen(seite, 'Alpen', ['Anna', 'Ben']);
  await seite.tippe('#neue-ausgabe');
  await seite.fuelle('#betrag', '50');
  await seite.fuelle('#beschreibung', 'Hütte');
  await seite.tippe('#speichern');
  await seite.warteAufElement('#ausgaben .buchung');

  await seite.tippe('nav.leiste button:last-child');
  await seite.warteAufText('h1', 'Einstellungen');
  assert.match(await seite.text('.sicherung'), /nicht verschlüsselt/);

  // Der Teilen-Dialog des Handys wird nachgestellt: Er merkt sich die Datei.
  await seite.werte(`navigator.canShare = () => true;
    navigator.share = async ({ files }) => { window.geteilt = { name: files[0].name, typ: files[0].type, text: await files[0].text() }; };`);
  await seite.tippe('#sicherung-speichern');
  await seite.warte('window.geteilt !== undefined');
  const geteilt = await seite.werte('window.geteilt');
  assert.match(geteilt.name, DATEINAME);
  assert.equal(geteilt.typ, 'application/json');
  const inhalt = JSON.parse(geteilt.text);
  assert.equal(inhalt.format, 'reisekasse-sicherung');
  assert.deepEqual(inhalt.reisen.map((/** @type {any} */ r) => r.name), ['Alpen']);
  assert.deepEqual(inhalt.buchungen.map((/** @type {any} */ b) => b.beschreibung), ['Hütte']);
  assert.equal(await seite.text('#sicherung-status'), 'Sicherung weitergegeben.');
  assert.ok(await seite.werte(PASST_IN_DIE_BREITE));
  gesichert = geteilt.text;
});

test('ohne Teilen-Dialog kommt die Sicherung als Download', async () => {
  const { seite } = geraetA;
  await seite.werte(`navigator.canShare = () => false;
    const blobAdresse = URL.createObjectURL;
    URL.createObjectURL = (datei) => { window.downloadText = datei.text(); return blobAdresse(datei); };
    HTMLAnchorElement.prototype.click = function () { window.download = { name: this.download, adresse: this.href }; };`);
  await seite.tippe('#sicherung-speichern');
  await seite.warte('window.download !== undefined');
  const download = await seite.werte('window.download');
  assert.match(download.name, DATEINAME);
  assert.match(download.adresse, /^blob:/);
  // Die CSP erlaubt kein fetch auf blob:-Adressen; der Text kommt daher direkt aus der Datei.
  const text = await seite.werte('window.downloadText');
  assert.equal(JSON.parse(text).reisen[0].name, 'Alpen');
  assert.match(await seite.text('#sicherung-status'), /als Download gespeichert/);
});

test('neues Gerät: beim ersten Start die Sicherung einlesen', async () => {
  geraetB = await starteEdge();
  const { seite } = geraetB;
  await seite.oeffne(server.url);
  assert.equal(await seite.text('h1'), 'Erste Reise anlegen');
  assert.equal(await seite.text('#sicherung-einlesen'), 'Sicherung einlesen …');
  assert.equal(await seite.werte('document.querySelector("#sicherung-speichern")'), null);

  await dateiWaehlen(seite, gesichert);
  await seite.warteAufElement('#sicherung-uebersicht');
  assert.match(await seite.text('#sicherung-uebersicht'), /Sicherung vom .*\n[\s\S]*Alpen · 1 Eintrag/);
  assert.equal(await seite.text('#sicherung-aenderungen'), '4 Einträge kommen neu dazu.');
  assert.ok(await seite.werte(PASST_IN_DIE_BREITE));

  await seite.tippe('#sicherung-uebernehmen');
  await seite.warteAufText('h1', 'Reisen');
  assert.deepEqual(await seite.texte('#reisen-liste .reise-name'), ['Alpen']);
  assert.match(await seite.text('.meldung'), /Sicherung eingelesen\. 4 Einträge kommen neu dazu\./);

  await seite.tippe('#reisen-liste .reise');
  await seite.warteAufElement('#ausgaben .buchung');
  assert.match(await seite.text('#ausgaben'), /Hütte/);

  // Dauerhaft im Speicher des Browsers, nicht nur im Arbeitsspeicher.
  await seite.neuLaden();
  await seite.warteAufElement('#ausgaben .buchung');
  assert.match(await seite.text('#ausgaben'), /Hütte/);
});

test('dieselbe Sicherung noch einmal und eine fremde Datei', async () => {
  const seite = /** @type {NonNullable<typeof geraetB>} */ (geraetB).seite;
  await seite.tippe('nav.leiste button:last-child');
  await seite.warteAufText('h1', 'Einstellungen');

  await dateiWaehlen(seite, gesichert);
  await seite.warteAufText('#sicherung-aenderungen', 'Alles aus dieser Sicherung ist schon auf diesem Gerät.');
  assert.equal(await seite.werte('document.querySelector("#sicherung-uebernehmen")'), null);
  await seite.tippe('#sicherung-abbrechen');
  await seite.warte('document.querySelector("#sicherung-uebersicht").hidden');

  await dateiWaehlen(seite, 'Einkaufsliste: Brot, Milch');
  await seite.warte('document.querySelector("#sicherung-fehler").textContent !== ""');
  assert.equal(await seite.text('#sicherung-fehler'), 'Diese Datei ist keine Sicherung der Reisekasse.');
  assert.equal(await seite.werte('document.querySelector("#sicherung-uebersicht").hidden'), true);
  assert.deepEqual(seite.konsolenfehler, []);
});
