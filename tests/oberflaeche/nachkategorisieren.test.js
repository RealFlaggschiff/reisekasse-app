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
  await reiseAnlegen(seite, 'Schweden', ['Mia', 'Jonas']);
  for (const [text, betrag] of [['Benzin', '20'], ['Benzin', '30'], ['Qwertz', '5'], ['Hotel', '90'], ['', '7']]) {
    await seite.tippe('#neue-ausgabe');
    await seite.fuelle('#beschreibung', text ?? '');
    await seite.fuelle('#betrag', betrag ?? '');
    await seite.tippe('#speichern');
    await seite.warteAufElement('#neue-ausgabe');
  }
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

const zeile = (/** @type {string} */ bereich, /** @type {number} */ n) => `#${bereich} > li:nth-child(${n})`;
const geprueft = () => edge.seite.werte(`[...document.querySelectorAll('.kategorie-stimmt')].map((k) => k.getAttribute('aria-pressed'))`);
const zurAuswertung = async () => {
  await edge.seite.werte(`location.hash = 'auswertung'`);
  await edge.seite.warteAufText('h1', 'Auswertung');
};

test('Einstieg in der Auswertung; nicht erkannte oben, gleiche Beschreibungen zusammen', async () => {
  const { seite } = edge;
  await zurAuswertung();
  assert.equal(await seite.text('#kategorien-pruefen'), '5 prüfen ›');
  await seite.tippe('#kategorien-pruefen');
  await seite.warteAufText('h1', 'Kategorien prüfen');
  assert.match(await seite.text(zeile('nicht-erkannt', 1)), /Ohne Beschreibung\s+Heute · 7,00 €\s+📦 Sonstiges/);
  assert.match(await seite.text(zeile('nicht-erkannt', 2)), /Qwertz\s+1 Ausgabe · 5,00 €\s+📦 Sonstiges/);
  assert.match(await seite.text(zeile('automatisch', 1)), /Hotel\s+1 Ausgabe · 90,00 €\s+🏨 Unterkunft/);
  assert.match(await seite.text(zeile('automatisch', 2)), /Benzin\s+2 Ausgaben · 50,00 €\s+⛽ Auto/);
  for (const width of [320, 360, 390]) {
    await seite.sende('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 2, mobile: true });
    assert.ok(await seite.werte('document.documentElement.scrollWidth <= innerWidth'), `passt in ${width} px`);
  }
});

test('Antippen ändert, ✓ bestätigt; die Zeile bleibt zum Korrigieren stehen', async () => {
  const { seite } = edge;
  const qwertz = zeile('nicht-erkannt', 2);
  await seite.tippe(`${qwertz} .kategorie-wahl`);
  assert.deepEqual(await gewaehlt(seite, qwertz), ['📦 Sonstiges']);
  await chipTippen(seite, qwertz, '🎁 Geschenke');
  await seite.warteAufText(`${qwertz} .kategorie-wahl`, '🎁 Geschenke');
  assert.equal(await seite.werte(`document.querySelector('${qwertz} .chips').hidden`), true);
  await seite.tippe(`${zeile('automatisch', 2)} .kategorie-stimmt`);
  await seite.warte(`document.querySelectorAll('.kategorie-stimmt[aria-pressed="true"]').length === 2`);
  assert.deepEqual(await geprueft(), ['false', 'true', 'false', 'true']);

  await seite.tippe(`${qwertz} .kategorie-wahl`);
  await chipTippen(seite, qwertz, '🍻 Getränke');
  await seite.warteAufText(`${qwertz} .kategorie-wahl`, '🍻 Getränke');
});

test('aufhören und weitermachen, auch nach dem Neuladen und in einer abgeschlossenen Reise', async () => {
  const { seite } = edge;
  await seite.tippe('#zur-auswertung');
  await seite.warteAufText('#kategorien-pruefen', '2 prüfen ›');
  assert.match(await seite.text('#auswertung-kategorien'), /🍻 Getränke/);
  await seite.werte(`location.hash = 'einstellungen'`);
  await seite.tippe('#reise-abschliessen');
  await seite.tippe('#reise-abschliessen');
  await seite.warteAufElement('#abschluss');
  await seite.werte(`location.hash = 'kategorien'`);
  await seite.warteAufText('h1', 'Kategorien prüfen');
  await seite.neuLaden();
  await seite.warteAufElement('#automatisch');
  assert.deepEqual(await seite.texte('.pruef-zeile strong'), ['Ohne Beschreibung', 'Hotel']);
});

test('„Rest stimmt so“ bestätigt alles Übrige, dann „Fertig“; danach ist nichts mehr offen', async () => {
  const { seite } = edge;
  assert.equal(await seite.text('#rest-stimmt'), 'Rest stimmt so');
  await seite.tippe('#rest-stimmt');
  await seite.warteAufText('#rest-stimmt', 'Fertig');
  assert.deepEqual(await geprueft(), ['true', 'true']);
  await seite.tippe('#rest-stimmt');
  await seite.warteAufText('h1', 'Auswertung');
  assert.equal(await seite.werte(`document.querySelector('#kategorien-pruefen')`), null);
  await seite.werte(`location.hash = 'kategorien'`);
  await seite.warteAufText('#nichts-offen', 'Alle Kategorien sind geprüft.');
  assert.deepEqual(seite.konsolenfehler, []);
});
