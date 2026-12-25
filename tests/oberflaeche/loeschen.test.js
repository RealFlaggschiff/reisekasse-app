// @ts-check
/** Reisen über den Papierkorb löschen (10d), mit einem zweiten Handy am Abgleich. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { starteEdge } from './edge.js';
import { EINRICHTUNG, zweitesHandy } from './hilfen.js';
import { falschesGithub } from '../einheit/falsches-github.js';
import { starteServer } from '../../werkzeuge/server.js';

/** @type {Awaited<ReturnType<typeof starteEdge>>} */
let edge;
/** @type {Awaited<ReturnType<typeof starteServer>>} */
let server;
/** @type {Awaited<ReturnType<typeof zweitesHandy>>} */
let b;
/** @type {Record<string, import('../../app/js/eintraege.js').Reise>} */
const reisen = {};
const github = falschesGithub();
const FREMD = 'Test <img src=x onerror=alert(1)>';

before(async () => {
  server = await starteServer();
  edge = await starteEdge();
  b = await zweitesHandy(github);
  await edge.seite.githubErsetzen(github.abrufen);
  for (const name of ['Rom', FREMD, 'Probe', 'Oslo', 'Wien']) {
    const reise = await b.kasse.reiseAnlegen({ name, basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: `Ben ${name.slice(0, 4)}` }] });
    const [anna = '', ben = ''] = reise.personenIds;
    await b.kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-19', beschreibung: `Essen ${name.slice(0, 4)}`, betrag: 3000, bezahltVon: anna, fuerPersonen: [anna, ben] });
    reisen[name] = reise;
    b.umgebung.weiter(1000);
  }
  await b.abgleich.abgleichen();
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

const namen = () => edge.seite.texte('.reise-name');
const angetippt = () => edge.seite.werte(`[...document.querySelectorAll('#loeschen-liste [aria-checked="true"] .reise-name')].map((e) => e.textContent)`);
const PASST = 'document.documentElement.scrollWidth <= innerWidth';

/** @param {string} name */
const antippen = (name) =>
  edge.seite.werte(`[...document.querySelectorAll('#loeschen-liste button')].find((k) => k.querySelector('.reise-name').textContent === ${JSON.stringify(name)}).click()`);

/** Alles, was die App auf dem Gerät gespeichert hat, als Text. */
const gespeichert = () =>
  edge.seite.werte(`(async () => {
    const { datenbankOeffnen } = await import('./js/datenbank.js');
    const db = await datenbankOeffnen();
    return JSON.stringify(await Promise.all(['personen', 'reisen', 'buchungen'].map((s) => db.alle(s))));
  })()`);

/** Das zweite Handy ändert etwas; danach holt die App es im Hintergrund. @param {() => Promise<unknown>} aendern */
async function vomAnderenHandy(aendern) {
  b.umgebung.weiter(Math.max(0, Date.now() - b.umgebung.jetzt().getTime()) + 1000);
  await aendern();
  await b.abgleich.abgleichen();
  const gelesen = () => github.anzahl('GET', new RegExp(`geraet-${b.kasse.geraetId}.json`));
  const vorher = gelesen();
  await edge.seite.werte(`window.dispatchEvent(new Event('online'))`);
  for (let i = 0; i < 100 && gelesen() === vorher; i++) await new Promise((f) => setTimeout(f, 50));
  assert.ok(gelesen() > vorher, 'die App hat die Datei geholt');
  await new Promise((f) => setTimeout(f, 500));
}

test('Papierkorb im Kopf: Reisen antippen, der Knopf zählt mit, Abbrechen lässt alles, wie es war', async () => {
  const { seite } = edge;
  await seite.oeffne(server.url);
  await seite.tippe('#abgleich-einrichten');
  await seite.fuelle('#abgleich-name', EINRICHTUNG.eigentuemer);
  await seite.fuelle('#abgleich-token', EINRICHTUNG.token);
  await seite.tippe('#abgleich-weiter');
  await seite.warteAufText('h1', 'Passphrase eingeben');
  await seite.fuelle('#abgleich-passphrase', EINRICHTUNG.passphrase);
  await seite.tippe('#abgleich-weiter');
  await seite.warteAufText('h1', 'Reisen');
  assert.ok(await seite.werte(PASST));

  await seite.tippe('#papierkorb');
  await seite.warteAufText('h1', 'Reisen löschen');
  assert.deepEqual(await namen(), ['Wien', 'Oslo', 'Probe', FREMD, 'Rom']);
  assert.equal(await seite.werte(`document.querySelectorAll('img').length`), 0);
  assert.equal(await seite.werte(`document.querySelector('#reisen-loeschen').disabled`), true);
  await antippen('Rom');
  assert.equal(await seite.text('#reisen-loeschen'), '1 Reise löschen …');
  await antippen('Probe');
  assert.equal(await seite.text('#reisen-loeschen'), '2 Reisen löschen …');
  await antippen('Rom');
  assert.deepEqual(await angetippt(), ['Probe']);
  assert.ok(await seite.werte(PASST));

  await seite.tippe('#loeschen-abbrechen');
  await seite.warteAufText('h1', 'Reisen');
  assert.equal((await namen()).length, 5);
});

test('Rückfrage nennt die Folgen; erst „Endgültig löschen“ entfernt die Reisen samt Inhalt, auch auf dem anderen Handy', async () => {
  const { seite } = edge;
  await seite.tippe('#papierkorb');
  await seite.warteAufElement('#loeschen-liste');
  await antippen('Probe');
  await seite.tippe('#reisen-loeschen');
  assert.match(await seite.text('#loeschen-frage'), /„Probe“ endgültig löschen\?.*1 Ausgabe wird entfernt, auch auf den anderen Handys\. Es sind noch Salden offen\..*nicht rückgängig/s);
  assert.ok(await seite.werte(PASST));

  await antippen(FREMD);
  assert.equal(await seite.text('#reisen-loeschen'), '2 Reisen löschen …', 'eine andere Auswahl braucht eine neue Rückfrage');
  await seite.tippe('#reisen-loeschen');
  const frage = await seite.text('#loeschen-frage');
  assert.ok(frage.includes('2 Reisen endgültig löschen?') && frage.includes(`„Probe“ und „${FREMD}“ mit 2 Ausgaben werden entfernt`), frage);
  await seite.tippe('#loeschen-doch-nicht');
  assert.deepEqual((await angetippt()).sort(), ['Probe', FREMD].sort());

  await seite.tippe('#reisen-loeschen');
  await seite.tippe('#loeschen-bestaetigen');
  await seite.warteAufText('h1', 'Reisen');
  assert.equal(await seite.text('.meldung'), '2 Reisen gelöscht.');
  assert.deepEqual(await namen(), ['Wien', 'Oslo', 'Rom']);
  const speicher = await gespeichert();
  assert.doesNotMatch(speicher, /Prob|Test/);
  assert.match(speicher, /Essen Oslo/);

  await seite.tippe('#abgleichen');
  await seite.warte(`document.querySelector('#abgleich-text').innerText.includes('Abgeglichen')`);
  await b.abgleich.abgleichen();
  assert.deepEqual(b.kasse.reisen().map((r) => r.name), ['Wien', 'Oslo', 'Rom']);
  await seite.neuLaden();
  await seite.warte(`document.querySelectorAll('.reise-name').length === 3`);
});

test('gelöscht auf dem anderen Handy, während die Reise hier offen ist: Meldung statt still die nächste Reise', async () => {
  const { seite } = edge;
  await seite.werte(`[...document.querySelectorAll('#reisen-liste button')].find((k) => k.innerText.includes('Rom')).click()`);
  await seite.warteAufText('#reise-titel', 'Rom');
  await vomAnderenHandy(() => b.kasse.reisenLoeschen([reisen.Rom?.id ?? '']));
  await seite.warteAufText('h1', 'Reisen');
  assert.equal(await seite.text('.meldung'), '„Rom“ wurde auf einem anderen Handy gelöscht.');
  assert.deepEqual(await namen(), ['Wien', 'Oslo']);
});

test('gelöscht, während man dort eine Ausgabe eingibt: Die Eingabe bleibt stehen, Speichern sagt, was los ist', async () => {
  const { seite } = edge;
  await seite.werte(`[...document.querySelectorAll('#reisen-liste button')].find((k) => k.innerText.includes('Oslo')).click()`);
  await seite.tippe('#neue-ausgabe');
  await seite.fuelle('#betrag', '10');
  await vomAnderenHandy(() => b.kasse.reisenLoeschen([reisen.Oslo?.id ?? '']));
  assert.equal(await seite.werte(`document.querySelector('#betrag').value`), '10');
  await seite.tippe('#speichern');
  await seite.warte(`document.querySelector('#fehler')?.textContent.includes('Reise gibt es nicht mehr')`);
  await seite.werte(`location.hash = 'ausgaben'`);
  await seite.warteAufText('h1', 'Reisen');
  assert.equal(await seite.text('.meldung'), '„Oslo“ wurde auf einem anderen Handy gelöscht.');
});

test('die letzte Reise gelöscht: Es geht mit „Erste Reise anlegen“ weiter', async () => {
  const { seite } = edge;
  await seite.tippe('#papierkorb');
  await seite.warteAufElement('#loeschen-liste');
  await antippen('Wien');
  await seite.tippe('#reisen-loeschen');
  await seite.tippe('#loeschen-bestaetigen');
  await seite.warteAufText('h1', 'Erste Reise anlegen');
  assert.equal(await seite.text('.meldung'), '„Wien“ gelöscht.');
  assert.doesNotMatch(await gespeichert(), /Anna|Ben|Wien/);
  assert.deepEqual(seite.konsolenfehler, []);
});
