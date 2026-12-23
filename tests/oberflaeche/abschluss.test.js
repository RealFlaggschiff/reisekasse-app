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

/** @param {string} selektor */
const gesperrt = (selektor) => edge.seite.werte(`document.querySelector(${JSON.stringify(selektor)}).matches(':disabled')`);
/** @param {string} selektor */
const gibtEs = (selektor) => edge.seite.werte(`document.querySelector(${JSON.stringify(selektor)}) !== null`);

/** @param {number} nummer 1 Ausgaben, 2 Saldo, 3 Auswertung, 4 Einstellungen */
async function bereich(nummer) {
  await edge.seite.tippe(`nav.leiste button:nth-child(${nummer})`);
  await edge.seite.warte(`document.querySelector('nav.leiste button:nth-child(${nummer})').getAttribute('aria-current') === 'page'`);
}

async function zurUebersicht() {
  await bereich(1);
  await edge.seite.tippe('#zu-reisen');
  await edge.seite.warteAufElement('#reisen-liste');
}

test('in der Übersicht steht „Läuft“, solange Salden offen sind', async () => {
  await zurUebersicht();
  assert.deepEqual(await edge.seite.texte('#reisen-liste .schild'), ['Läuft']);
  assert.deepEqual(await edge.seite.texte('#reisen-liste .reise-name'), ['Rom']);
  await edge.seite.tippe('#reisen-liste button');
  await edge.seite.warteAufElement('#neue-ausgabe');
});

test('mit offenen Salden fragt „Reise abschließen“ erst nach', async () => {
  const { seite } = edge;
  await bereich(2);
  await seite.tippe('#reise-abschliessen');
  assert.equal(await seite.text('#reise-abschliessen'), 'Trotzdem abschließen?');
  assert.equal(await gibtEs('#abschluss'), false);
  await seite.tippe('#reise-abschliessen');
  await seite.warteAufElement('#abschluss');
  assert.match(await seite.text('.meldung'), /Reise abgeschlossen/);
  assert.match(await seite.text('#abschluss'), /Abgeschlossen am \d\d\.\d\d\.\d{4}/);
  assert.equal(await gibtEs('.bezahlt'), false, 'kein „Als bezahlt erfassen“ mehr');
  assert.equal(await gibtEs('#reise-abschliessen'), false);
  assert.equal(await gibtEs('#teilen'), true, 'Teilen geht weiter');
});

test('eine abgeschlossene Reise lässt sich ansehen, aber nicht ändern', async () => {
  const { seite } = edge;
  await bereich(1);
  await seite.warteAufElement('#abschluss');
  assert.equal(await gibtEs('#neue-ausgabe'), false);

  await seite.tippe('#ausgaben .buchung');
  await seite.warteAufText('h1', 'Ausgabe');
  assert.equal(await gibtEs('#speichern'), false);
  assert.equal(await gibtEs('#loeschen'), false);
  assert.equal(await gesperrt('#betrag'), true);
  assert.equal(await gesperrt('#beschreibung'), true);
  assert.equal(await seite.werte('document.querySelector("#betrag").value'), '30,00');
  assert.match(await seite.text('#kategorie'), /Unterkunft/, 'die Kategorie bleibt lesbar');
  assert.equal(await gesperrt('#kategorie'), true);

  await seite.werte('location.hash = "neu"');
  await seite.warteAufText('h1', 'Neue Ausgabe');
  assert.equal(await gibtEs('#betrag'), false);
  assert.equal(await gibtEs('#abschluss'), true);
  await seite.werte('location.hash = "ausgaben"');
  await seite.warteAufElement('#ausgaben');

  await bereich(4);
  await seite.warteAufElement('#abschluss');
  assert.equal(await gesperrt('#reise-name'), true);
  assert.equal(await gesperrt('#person-hinzufuegen'), true);
  assert.equal(await gesperrt('#ich-bin'), false, '„Ich bin“ gehört zum Gerät, nicht zur Reise');
  assert.equal(await gibtEs('#reise-abschliessen'), false);

  await zurUebersicht();
  assert.deepEqual(await seite.texte('#reisen-liste .schild'), ['Abgeschlossen']);
  assert.equal(await gibtEs('#reisen-liste li.zu'), true);
  await seite.tippe('#reisen-liste button');
  await seite.warteAufElement('#abschluss');
});

test('„Wieder öffnen“ macht die Reise wieder änderbar', async () => {
  const { seite } = edge;
  await bereich(4);
  await seite.tippe('#wieder-oeffnen');
  await seite.warteAufElement('#reise-abschliessen');
  assert.match(await seite.text('.meldung'), /Reise wieder geöffnet/);
  assert.equal(await gibtEs('#abschluss'), false);
  assert.equal(await gesperrt('#reise-name'), false);
  await bereich(1);
  await seite.warteAufElement('#neue-ausgabe');
});

test('ausgeglichen: Schild „Ausgeglichen“ und Abschließen ohne Rückfrage', async () => {
  const { seite } = edge;
  await bereich(2);
  await seite.tippe('.ueberweisung .bezahlt');
  await seite.tippe('.ueberweisung .bezahlt');
  await seite.warteAufElement('#quitt');

  await zurUebersicht();
  assert.deepEqual(await seite.texte('#reisen-liste .schild'), ['Ausgeglichen']);
  await seite.tippe('#reisen-liste button');
  await seite.warteAufElement('#neue-ausgabe');

  await bereich(2);
  await seite.tippe('#reise-abschliessen');
  await seite.warteAufElement('#abschluss');
  assert.equal(await seite.werte('document.querySelectorAll(".fehler:not(:empty)").length'), 0);
});
