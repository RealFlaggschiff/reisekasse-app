// @ts-check
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { starteEdge } from './edge.js';
import { falschesGithub, ZUGANG } from '../einheit/falsches-github.js';
import { EINRICHTUNG, reiseAnlegen } from './hilfen.js';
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
const PASSPHRASE = 'blaue Tasse am Strand';
/** Der Teilen-Dialog des Handys wird nachgestellt: Er merkt sich die Datei. */
const TEILEN = `navigator.canShare = () => true;
  navigator.share = async ({ files }) => { window.geteilt = { name: files[0].name, typ: files[0].type, text: await files[0].text() }; };`;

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

test('Einstellungen: Sicherung mit eigener Passphrase verschlüsselt über den Teilen-Dialog speichern', async () => {
  const { seite } = geraetA;
  await seite.oeffne(server.url);
  await reiseAnlegen(seite, 'Alpen', ['Anna', 'Ben']);
  await seite.tippe('#neue-ausgabe');
  await seite.fuelle('#betrag', '50');
  await seite.fuelle('#beschreibung', 'Hütte');
  await seite.tippe('#speichern');
  await seite.warteAufElement('#ausgaben .buchung');

  await seite.werte(`location.hash = 'app-einstellungen'`);
  await seite.warteAufText('h1', 'Einstellungen');
  assert.match(await seite.text('.sicherung'), /mit einer Passphrase verschlüsselt/);

  await seite.werte(TEILEN);
  await seite.tippe('#sicherung-speichern');
  assert.match(await seite.text('#sicherung-eingabe'), /Ohne die Passphrase lässt sich die Datei nie mehr öffnen/);
  assert.ok(await seite.werte(PASST_IN_DIE_BREITE));
  await seite.fuelle('#sicherung-passphrase', 'kurz');
  await seite.tippe('#sicherung-weiter');
  await seite.warte(`document.querySelector('#sicherung-passphrase-fehler').textContent.includes('mindestens 12 Zeichen')`);
  assert.equal(await seite.werte('window.geteilt'), undefined);
  await seite.fuelle('#sicherung-passphrase', PASSPHRASE);
  await seite.tippe('#sicherung-weiter');
  await seite.warte('window.geteilt !== undefined', 10000);
  const geteilt = await seite.werte('window.geteilt');
  assert.match(geteilt.name, DATEINAME);
  assert.equal(geteilt.typ, 'application/json');
  assert.equal(JSON.parse(geteilt.text).format, 'reisekasse-sicherung-verschluesselt');
  for (const geheim of ['Alpen', 'Hütte', 'Anna', PASSPHRASE]) assert.ok(!geteilt.text.includes(geheim), geheim);
  await seite.warteAufText('#sicherung-status', 'Sicherung weitergegeben.');
  assert.equal(await seite.werte(`document.querySelector('#sicherung-passphrase')`), null, 'die Passphrase steht nirgends mehr');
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
  await seite.fuelle('#sicherung-passphrase', PASSPHRASE);
  await seite.tippe('#sicherung-weiter');
  await seite.warte('window.download !== undefined', 10000);
  const download = await seite.werte('window.download');
  assert.match(download.name, DATEINAME);
  assert.match(download.adresse, /^blob:/);
  // Die CSP erlaubt kein fetch auf blob:-Adressen; der Text kommt daher direkt aus der Datei.
  const text = await seite.werte('window.downloadText');
  assert.equal(JSON.parse(text).format, 'reisekasse-sicherung-verschluesselt');
  await seite.warte(`document.querySelector('#sicherung-status').textContent.includes('als Download gespeichert')`);
});

test('dauert das Verschlüsseln zu lange für den Teilen-Dialog, genügt ein weiterer Tipp', async () => {
  const { seite } = geraetA;
  await seite.neuLaden();
  await seite.warteAufText('h1', 'Einstellungen');
  await seite.werte(`${TEILEN}
    window.aktiv = false;
    Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { get isActive() { return window.aktiv; } } });`);
  await seite.tippe('#sicherung-speichern');
  await seite.fuelle('#sicherung-passphrase', PASSPHRASE);
  await seite.tippe('#sicherung-weiter');
  await seite.warteAufElement('#sicherung-weitergeben');
  assert.equal(await seite.werte('window.geteilt'), undefined);
  await seite.werte('window.aktiv = true');
  await seite.tippe('#sicherung-weitergeben');
  await seite.warteAufText('#sicherung-status', 'Sicherung weitergegeben.');
  assert.equal(await seite.werte(`document.querySelector('#sicherung-eingabe').hidden`), true);
});

test('Abbrechen während des Verschlüsselns speichert nichts', async () => {
  const { seite } = geraetA;
  await seite.werte('delete window.geteilt');
  await seite.tippe('#sicherung-speichern');
  await seite.fuelle('#sicherung-passphrase', PASSPHRASE);
  await seite.werte(`document.querySelector('#sicherung-weiter').click(); document.querySelector('#sicherung-eingabe-abbrechen').click();`);
  // Dieselbe Rechnung noch einmal dauert mindestens so lange wie die abgebrochene.
  await seite.werte(`(async () => {
    const v = await import('./js/verschluesselung.js');
    for (let i = 0; i < 2; i++) await v.metadateiAnlegen('nur zum Warten gedacht', (n) => crypto.getRandomValues(new Uint8Array(n)));
  })()`);
  assert.equal(await seite.werte('window.geteilt'), undefined);
  assert.equal(await seite.text('#sicherung-status'), '');
  assert.deepEqual(seite.konsolenfehler, []);
});

test('neues Gerät: beim ersten Start die Sicherung einlesen', async () => {
  geraetB = await starteEdge();
  const { seite } = geraetB;
  await seite.oeffne(server.url);
  assert.equal(await seite.text('h1'), 'Erste Reise anlegen');
  assert.equal(await seite.text('#sicherung-einlesen'), 'Sicherung einlesen …');
  assert.equal(await seite.werte('document.querySelector("#sicherung-speichern")'), null);

  await dateiWaehlen(seite, gesichert);
  await seite.fuelle('#sicherung-passphrase', 'falsche Tasse am Strand');
  await seite.tippe('#sicherung-weiter');
  await seite.warte(`document.querySelector('#sicherung-passphrase-fehler').textContent.includes('Passphrase ist falsch')`, 10000);
  await seite.fuelle('#sicherung-passphrase', PASSPHRASE);
  // Das Feld steht hier im Formular der ersten Reise; die Eingabetaste darf keine anlegen.
  await seite.sende('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await seite.sende('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await seite.warte(`!document.querySelector('#sicherung-uebersicht').hidden`, 10000);
  assert.equal(await seite.text('h1'), 'Erste Reise anlegen');
  assert.equal(await seite.werte(`document.querySelector('#sicherung-eingabe').hidden`), true);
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
  await seite.werte(`location.hash = 'app-einstellungen'`);
  await seite.warteAufText('h1', 'Einstellungen');

  await dateiWaehlen(seite, gesichert);
  await seite.fuelle('#sicherung-passphrase', PASSPHRASE);
  await seite.tippe('#sicherung-weiter');
  await seite.warte(`!document.querySelector('#sicherung-uebersicht').hidden`, 10000);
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

test('alte, unverschlüsselte Sicherungen lassen sich weiter einlesen', async () => {
  const seite = /** @type {NonNullable<typeof geraetB>} */ (geraetB).seite;
  const alt = { format: 'reisekasse-sicherung', version: 1, erstellt: '2026-12-21T10:00:00.000Z', personen: [], reisen: [], buchungen: [] };
  await dateiWaehlen(seite, JSON.stringify(alt));
  await seite.warteAufText('#sicherung-aenderungen', 'Alles aus dieser Sicherung ist schon auf diesem Gerät.');
  assert.equal(await seite.werte(`document.querySelector('#sicherung-eingabe').hidden`), true);
});

test('mit Abgleich genügt zum Speichern ein Tipp, und das Gerät öffnet seine Sicherung ohne Eingabe', async () => {
  const seite = /** @type {NonNullable<typeof geraetB>} */ (geraetB).seite;
  const github = falschesGithub();
  await seite.githubErsetzen(github.abrufen);
  await seite.werte('location.hash = "abgleich"');
  await seite.fuelle('#abgleich-name', ZUGANG.eigentuemer);
  await seite.fuelle('#abgleich-token', ZUGANG.token);
  await seite.tippe('#abgleich-weiter');
  await seite.warteAufText('h1', 'Passphrase ausdenken');
  await seite.fuelle('#abgleich-passphrase', EINRICHTUNG.passphrase);
  await seite.tippe('#abgleich-weiter');
  await seite.warte(`document.querySelector('h1').textContent === 'Einstellungen'`, 10000);

  assert.match(await seite.text('.sicherung'), /mit der Passphrase deines Abgleichs/);
  await seite.werte(TEILEN);
  await seite.tippe('#sicherung-speichern');
  await seite.warteAufText('#sicherung-status', 'Sicherung weitergegeben.');
  const { text } = await seite.werte('window.geteilt');
  assert.equal(JSON.parse(text).format, 'reisekasse-sicherung-verschluesselt');
  await dateiWaehlen(seite, text);
  await seite.warteAufText('#sicherung-aenderungen', 'Alles aus dieser Sicherung ist schon auf diesem Gerät.');
  // 404 (noch leeres Repository) schreibt der Browser selbst in die Konsole.
  assert.deepEqual(seite.konsolenfehler.filter((f) => !/status of 404/.test(f)), []);
});
