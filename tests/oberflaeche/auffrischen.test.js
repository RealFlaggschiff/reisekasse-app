// @ts-check
/** Was auf dem Bildschirm bleibt oder erscheint, während der Abgleich im Hintergrund neue Daten bringt. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { starteEdge } from './edge.js';
import { chipTippen, EINRICHTUNG, zweitesHandy } from './hilfen.js';
import { verschluesseln } from '../../app/js/verschluesselung.js';
import { falschesGithub } from '../einheit/falsches-github.js';
import { starteServer } from '../../werkzeuge/server.js';

/** @type {Awaited<ReturnType<typeof starteEdge>>} */
let edge;
/** @type {Awaited<ReturnType<typeof starteServer>>} */
let server;
/** @type {Awaited<ReturnType<typeof zweitesHandy>>} */
let b;
/** @type {import('../../app/js/eintraege.js').Reise} */
let rom;
const github = falschesGithub();

before(async () => {
  server = await starteServer();
  edge = await starteEdge();
  b = await zweitesHandy(github);
  await edge.seite.githubErsetzen(github.abrufen);
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

/** Das zweite Handy ändert etwas und lädt es hoch; danach holt die App es im Hintergrund. @param {() => Promise<unknown>} aendern */
async function vomAnderenHandy(aendern) {
  const { seite } = edge;
  b.umgebung.weiter(Math.max(0, Date.now() - b.umgebung.jetzt().getTime()) + 1000);
  await b.abgleich.abgleichen();
  await aendern();
  await b.abgleich.abgleichen();
  const datei = `geraet-${b.kasse.geraetId}.json`;
  const gelesen = () => github.anzahl('GET', new RegExp(datei));
  const vorher = gelesen();
  await seite.werte(`window.dispatchEvent(new Event('online'))`);
  for (let i = 0; i < 100 && gelesen() === vorher; i++) await new Promise((f) => setTimeout(f, 50));
  assert.ok(gelesen() > vorher, 'die App hat die Datei geholt');
  // Entschlüsseln, übernehmen und neu zeichnen dauert noch einen Moment.
  await new Promise((f) => setTimeout(f, 500));
}

const ausgabe = (/** @type {string} */ beschreibung) =>
  b.kasse.buchungSpeichern({ reiseId: rom.id, art: 'ausgabe', datum: '2026-12-19', beschreibung, betrag: 3000, bezahltVon: rom.personenIds[0] ?? '', fuerPersonen: rom.personenIds });

/** @param {string} ziel */
const gehe = (ziel) => edge.seite.werte(`location.hash = '${ziel}'`);

test('eingerichtet, aber noch keine Reise: Der Grund steht da, und man kann es noch einmal versuchen', async () => {
  const { seite } = edge;
  const [schluessel] = b.schluessel.values();
  assert.ok(schluessel);
  const neuer = JSON.stringify({ format: 'reisekasse-sicherung', version: 99, erstellt: new Date().toISOString(), personen: [], reisen: [], buchungen: [] });
  github.dateien.set('geraet-neuer.json', await verschluesseln(neuer, 'stand', schluessel, (n) => webcrypto.getRandomValues(new Uint8Array(n))));

  await seite.oeffne(server.url);
  await seite.tippe('#abgleich-einrichten');
  await seite.fuelle('#abgleich-name', EINRICHTUNG.eigentuemer);
  await seite.fuelle('#abgleich-token', EINRICHTUNG.token);
  await seite.tippe('#abgleich-weiter');
  await seite.warteAufText('h1', 'Passphrase eingeben');
  await seite.fuelle('#abgleich-passphrase', EINRICHTUNG.passphrase);
  await seite.tippe('#abgleich-weiter');
  await seite.warteAufText('h1', 'Erste Reise anlegen');
  assert.match(await seite.text('.meldung'), /eingerichtet.*neueren Fassung/s);
  assert.match(await seite.text('#abgleich-stand'), /neueren Fassung/);
  assert.equal(await seite.werte(`document.querySelector('#abgleich-einrichten')`), null);

  github.dateien.delete('geraet-neuer.json');
  rom = await b.kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }] });
  await b.abgleich.abgleichen();
  await seite.tippe('#abgleich-jetzt');
  await seite.warteAufText('#reise-titel', 'Rom');
});

test('andere Basiswährung, während man eine Ausgabe eingibt: Meldung statt falschem Betrag', async () => {
  const { seite } = edge;
  await seite.tippe('#neue-ausgabe');
  await seite.fuelle('#betrag', '10');
  await vomAnderenHandy(() => b.kasse.reiseAendern(rom.id, { basiswaehrung: 'USD' }));
  await seite.tippe('#speichern');
  await seite.warte(`document.querySelector('#fehler')?.textContent.includes('USD')`);
  await vomAnderenHandy(() => b.kasse.reiseAendern(rom.id, { basiswaehrung: 'EUR' }));
  await seite.fuelle('#beschreibung', 'Taxi');
  await seite.tippe('#speichern');
  await seite.warteAufElement('#neue-ausgabe');
});

test('eine Meldung bleibt stehen, wenn direkt danach neue Daten kommen', async () => {
  const { seite } = edge;
  assert.equal(await seite.text('.meldung'), 'Gespeichert.');
  await vomAnderenHandy(() => ausgabe('Museum'));
  await seite.warte(`document.body.innerText.includes('Museum')`);
  assert.equal(await seite.text('.meldung'), 'Gespeichert.');
  await gehe('saldo');
  await seite.warteAufText('h1', 'Saldo');
  assert.equal(await seite.werte(`document.querySelector('.meldung')`), null);
});

test('Rückfragen im Saldo bleiben offen', async () => {
  const { seite } = edge;
  await seite.tippe('.bezahlt');
  await vomAnderenHandy(() => ausgabe('Eis'));
  assert.match(await seite.text('.bezahlt'), /Ja, erfassen/);
  await gehe('ausgaben');
  await seite.warteAufElement('#neue-ausgabe');
  await gehe('saldo');
  await seite.tippe('#reise-abschliessen');
  await vomAnderenHandy(() => ausgabe('Kaffee'));
  assert.equal(await seite.text('#reise-abschliessen'), 'Trotzdem abschließen?');
});

test('Kategorien prüfen: Bestätigtes und die offene Auswahl bleiben stehen', async () => {
  const { seite } = edge;
  await gehe('kategorien');
  await seite.warteAufText('h1', 'Kategorien prüfen');
  await seite.tippe('.pruef-zeile .kategorie-stimmt');
  await seite.warte(`document.querySelector('.kategorie-stimmt').getAttribute('aria-pressed') === 'true'`);
  const zeilen = await seite.werte(`document.querySelectorAll('.pruef-zeile').length`);
  await vomAnderenHandy(() => ausgabe('Zoo'));
  assert.equal(await seite.werte(`document.querySelector('.kategorie-stimmt').getAttribute('aria-pressed')`), 'true');
  assert.equal(await seite.werte(`document.querySelectorAll('.pruef-zeile').length`), zeilen);
});

test('Text unter dem Symbol verschwindet auch, wenn der Abgleich neue Daten gebracht hat', async () => {
  const { seite } = edge;
  await gehe('ausgaben');
  await seite.warteAufElement('#abgleichen');
  b.umgebung.weiter(1000);
  await b.abgleich.abgleichen();
  await ausgabe('Theater');
  await b.abgleich.abgleichen();
  await seite.tippe('#abgleichen');
  await seite.warte(`document.body.innerText.includes('Theater') && document.querySelector('#abgleich-text').innerText.includes('Abgeglichen')`);
  await seite.warte(`document.querySelector('#abgleich-text').hidden`, 9000);
  assert.deepEqual(seite.konsolenfehler, []);
});

test('andere Inhaber des gemeinsamen Kontos, während man eingibt oder nachfragt: Meldung statt Buchung für die Falschen', async () => {
  const { seite } = edge;
  const see = await b.kasse.reiseAnlegen({ name: 'See', basiswaehrung: 'EUR', personen: [{ name: 'Mia' }, { name: 'Jonas' }, { name: 'Lena' }] });
  const [mia = '', jonas = '', lena = ''] = see.personenIds;
  const konto = (/** @type {string[]} */ inhaber) => b.kasse.kontoSetzen(see.id, { inhaber, ein: true });
  await gehe('reisen');
  await vomAnderenHandy(async () => {
    await konto([mia, jonas]);
    await b.kasse.buchungSpeichern({ reiseId: see.id, art: 'ausgabe', datum: '2026-12-19', beschreibung: 'Markt', betrag: 9000, bezahltVon: '', vonKonto: true, fuerPersonen: see.personenIds });
  });
  await seite.werte(`[...document.querySelectorAll('#reisen-liste button')].find((k) => k.innerText.includes('See')).click()`);
  await seite.warteAufText('#reise-titel', 'See');

  await seite.tippe('#neue-ausgabe');
  await seite.fuelle('#betrag', '10');
  await chipTippen(seite, '#bezahlt-von', 'Gemeinsames Konto');
  await vomAnderenHandy(() => konto([mia, lena]));
  await seite.tippe('#speichern');
  await seite.warte(`document.querySelector('#fehler')?.textContent.includes('Konto wurde inzwischen geändert')`);

  await vomAnderenHandy(() => konto([mia, jonas]));
  await gehe('saldo');
  await chipTippen(seite, '#ausgleich-weg', 'Gemeinsames Konto');
  await seite.tippe('.ueberweisung .bezahlt');
  await vomAnderenHandy(() => konto([mia, lena]));
  await seite.tippe('.ueberweisung .bezahlt');
  await seite.warte(`[...document.querySelectorAll('.fehler')].some((f) => f.textContent.includes('Konto wurde inzwischen geändert'))`);
  await gehe('ausgaben');
  await seite.warteAufElement('#neue-ausgabe');
  assert.equal(await seite.werte(`document.querySelectorAll('#ausgaben .buchung').length`), 1);
});
