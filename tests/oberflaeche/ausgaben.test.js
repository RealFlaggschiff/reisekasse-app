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
  await edge.seite.oeffne(server.url);
  await reiseAnlegen(edge.seite, 'Rom', ['Anna', 'Ben', 'Carla']);
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

const BUCHUNGEN = '[...document.querySelectorAll("#ausgaben .buchung")].map((e) => e.innerText.replace(/\\s+/g, " ").trim())';

test('neue Ausgabe: Betrag hat den Fokus, alles andere ist vorbelegt, Vorschau zeigt die Anteile', async () => {
  const { seite } = edge;
  await seite.tippe('#neue-ausgabe');
  await seite.warte('document.activeElement?.id === "betrag"');
  assert.deepEqual(await gewaehlt(seite, '#bezahlt-von'), ['Anna']);
  assert.deepEqual(await gewaehlt(seite, '#fuer'), ['Anna', 'Ben', 'Carla']);
  assert.match(await seite.werte('document.querySelector("#datum").value'), /^\d{4}-\d{2}-\d{2}$/);

  await seite.fuelle('#betrag', '10');
  assert.equal(await seite.text('#vorschau'), 'Je Person 3,33 € (Anna 3,34 €)');
  await seite.fuelle('#beschreibung', 'Abendessen');
  await seite.tippe('#speichern');

  await seite.warteAufElement('#ausgaben');
  assert.deepEqual(await seite.werte(BUCHUNGEN), ['Abendessen Anna · für alle 10,00 €']);
  assert.equal(await seite.text('.tag'), 'Heute');
  assert.equal(await seite.text('#gesamt'), '10,00 €');
});

test('Zahler und Personen wählen; der Zahler bleibt für die nächste Ausgabe vorbelegt', async () => {
  const { seite } = edge;
  await seite.tippe('#neue-ausgabe');
  await chipTippen(seite, '#bezahlt-von', 'Ben');
  await seite.tippe('#fuer-keiner');
  assert.deepEqual(await gewaehlt(seite, '#fuer'), []);
  await chipTippen(seite, '#fuer', 'Carla');
  await seite.fuelle('#betrag', '7,90');
  assert.equal(await seite.text('#vorschau'), 'Trägt allein 7,90 €');
  await seite.fuelle('#beschreibung', 'Tuk-Tuk');
  await seite.tippe('#speichern');
  await seite.warte(`${BUCHUNGEN}.length === 2`);
  assert.deepEqual(await seite.werte(BUCHUNGEN), ['Tuk-Tuk Ben · für Carla 7,90 €', 'Abendessen Anna · für alle 10,00 €']);

  await seite.tippe('#neue-ausgabe');
  assert.deepEqual(await gewaehlt(seite, '#bezahlt-von'), ['Ben']);
  await seite.tippe('.kopf .link');
  await seite.warteAufElement('#neue-ausgabe');
});

test('falsche Eingaben werden verständlich gemeldet und nichts wird gespeichert', async () => {
  const { seite } = edge;
  await seite.tippe('#neue-ausgabe');
  await seite.tippe('#speichern');
  assert.equal(await seite.text('#fehler'), 'Der Betrag fehlt.');
  await seite.fuelle('#betrag', '1,234');
  await seite.tippe('#speichern');
  assert.match(await seite.text('#fehler'), /Nachkommastellen/);
  await seite.fuelle('#betrag', '5');
  await seite.tippe('#fuer-keiner');
  await seite.tippe('#speichern');
  assert.match(await seite.text('#fehler'), /für wen/);
  await seite.tippe('.kopf .link');
  await seite.warte(`${BUCHUNGEN}.length === 2`);
});

test('bearbeiten und löschen mit Rückfrage', async () => {
  const { seite } = edge;
  await seite.tippe('#ausgaben .buchung');
  assert.equal(await seite.text('h1'), 'Ausgabe bearbeiten');
  assert.equal(await seite.werte('document.querySelector("#betrag").value'), '7,90');
  await seite.fuelle('#betrag', '8,10');
  await seite.tippe('#speichern');
  await seite.warte(`${BUCHUNGEN}[0] === "Tuk-Tuk Ben · für Carla 8,10 €"`);
  assert.equal(await seite.text('#gesamt'), '18,10 €');

  await seite.tippe('#ausgaben .buchung');
  await seite.tippe('#loeschen');
  assert.equal(await seite.text('#loeschen'), 'Wirklich löschen?');
  await seite.tippe('#loeschen');
  await seite.warte(`${BUCHUNGEN}.length === 1`);
  assert.match(await seite.text('.meldung'), /gelöscht/);
  assert.equal(await seite.text('#gesamt'), '10,00 €');
  assert.ok(await seite.werte('document.documentElement.scrollWidth <= innerWidth'));
  assert.deepEqual(seite.konsolenfehler, []);
});
