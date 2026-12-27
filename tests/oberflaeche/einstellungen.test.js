// @ts-check
/** Einstellungen der Reise (10i): oben die Karte zum Abschließen und Wieder öffnen, dann Name und „Ich bin“, darunter Zeilen mit eigener Seite. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { starteEdge } from './edge.js';
import { chipTippen, reiseAnlegen, waehrungWaehlen } from './hilfen.js';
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

/** Zeilen der Liste als „Titel: Wert“. */
const zeilen = () =>
  edge.seite.werte(`[...document.querySelectorAll('#einstellungen-liste button')].map((e) => [...e.children].map((k) => k.textContent).join(': '))`);

/** @param {string} titel */
async function oeffne(titel) {
  const { seite } = edge;
  await seite.werte(`[...document.querySelectorAll('#einstellungen-liste button')].find((e) => e.firstChild.textContent === ${JSON.stringify(titel)}).click()`);
  await seite.warteAufText('h1', titel);
}

async function zurueck() {
  await edge.seite.tippe('#zurueck');
  await edge.seite.warteAufText('h1', 'Einstellungen');
}

test('Name und „Ich bin“ stehen direkt da, der Rest als kurze Liste mit den aktuellen Werten', async () => {
  const { seite } = edge;
  await seite.tippe('nav.leiste button:last-child');
  await seite.warteAufText('h1', 'Einstellungen');
  assert.deepEqual(await zeilen(), ['Personen: Anna, Ben, Carla', 'Gemeinsames Konto: Aus', 'Währungen: EUR']);
  assert.equal(await seite.werte(`document.querySelector('#reise-name').value`), 'Rom');
  assert.equal(await seite.werte(`document.querySelector('#ich-bin').selectedOptions[0].textContent`), 'Nicht festgelegt');
  const darueber = await seite.werte(`['reise-name', 'ich-bin'].map((id) => {
    const text = document.querySelector('label[for="' + id + '"]').getBoundingClientRect();
    return text.bottom <= document.getElementById(id).getBoundingClientRect().top;
  })`);
  assert.deepEqual(darueber, [true, true], 'die Überschrift steht über dem Feld');
});

test('Name und „Ich bin“ lassen sich direkt ändern; ein leerer Name wird gemeldet', async () => {
  const { seite } = edge;
  await seite.fuelle('#reise-name', ' ');
  await seite.warte(`document.querySelector('.inhalt > .fehler').textContent.includes('braucht einen Namen')`);
  assert.equal(await seite.text('#reise-titel'), 'Rom');
  await seite.fuelle('#reise-name', 'Rom 2027');
  await seite.warteAufText('#reise-titel', 'Rom 2027');
  await seite.werte(`(() => { const s = document.querySelector('#ich-bin'); s.selectedIndex = 2; s.dispatchEvent(new Event('change')); })()`);
  await seite.warte(`document.querySelector('#ich-bin').selectedOptions[0].textContent === 'Ben'`);
  assert.equal(await seite.werte(`document.querySelector('.inhalt > .fehler').textContent`), '');
});

test('jede Zeile öffnet ihre Seite, der Pfeil führt zurück, und die Liste zeigt den neuen Wert', async () => {
  const { seite } = edge;
  await oeffne('Personen');
  assert.equal(await seite.text('nav.leiste [aria-current="page"]'), 'Einstellungen');
  await seite.fuelle('#person-name', 'Dora');
  await seite.tippe('#person-hinzufuegen');
  await seite.warte(`document.querySelectorAll('#personen li').length === 4`);
  assert.equal(await seite.text('h1'), 'Personen', 'nach einer Änderung bleibt man auf der Seite');
  await zurueck();

  await oeffne('Gemeinsames Konto');
  await chipTippen(seite, '#konto-inhaber', 'Anna');
  await chipTippen(seite, '#konto-inhaber', 'Ben');
  await seite.tippe('#konto-einschalten');
  await seite.warteAufElement('#konto-ein');
  await zurueck();

  await oeffne('Währungen');
  assert.deepEqual(await seite.texte('.inhalt h2'), ['Basiswährung', 'Weitere Währungen']);
  await waehrungWaehlen(seite, '#reise-waehrung', 'CHF');
  await seite.warte(`document.querySelector('#reise-waehrung').textContent.startsWith('CHF')`);
  await waehrungWaehlen(seite, '#waehrung-neu', 'THB');
  await seite.warte(`document.querySelectorAll('#reise-waehrungen li').length === 1`);
  await zurueck();
  assert.deepEqual(await zeilen(), ['Personen: Anna, Ben, Carla, Dora', 'Gemeinsames Konto: Anna und Ben', 'Währungen: CHF, THB']);
});

test('Abschließen und Wieder öffnen stehen an derselben Stelle über der Liste', async () => {
  const { seite } = edge;
  const oben = (/** @type {string} */ selektor) => seite.werte(`(() => {
    const e = document.querySelector(${JSON.stringify(selektor)});
    const karte = e.closest('.karte');
    return { zuerst: karte.previousElementSibling.tagName, y: Math.round(karte.getBoundingClientRect().top), vorDerListe: karte.getBoundingClientRect().bottom <= document.querySelector('#einstellungen-liste').getBoundingClientRect().top };
  })()`);
  assert.equal(await seite.text('.karte .schild'), 'Läuft');
  const vorher = await oben('#reise-abschliessen');
  assert.deepEqual([vorher.zuerst, vorher.vorDerListe], ['H1', true]);
  await seite.tippe('#reise-abschliessen');
  await seite.warteAufElement('#wieder-oeffnen');
  assert.match(await seite.text('.meldung'), /Reise abgeschlossen/);
  // Neu öffnen, damit die Bestätigung oben nichts verschiebt.
  await seite.neuLaden();
  await seite.warteAufElement('#wieder-oeffnen');
  assert.deepEqual(await oben('#wieder-oeffnen'), vorher);
});

test('abgeschlossen: Alles bleibt lesbar, ist aber gesperrt; nur „Ich bin“ gehört zum Handy', async () => {
  const { seite } = edge;
  const gesperrt = (/** @type {string} */ selektor) => seite.werte(`document.querySelector(${JSON.stringify(selektor)}).matches(':disabled')`);
  assert.equal(await gesperrt('#reise-name'), true);
  assert.equal(await gesperrt('#ich-bin'), false);
  for (const [titel, feld] of /** @type {[string, string][]} */ ([
    ['Personen', '#person-hinzufuegen'],
    ['Gemeinsames Konto', '#konto-ein button'],
    ['Währungen', '#reise-waehrung'],
    ['Währungen', '#waehrung-neu'],
  ])) {
    await oeffne(titel);
    assert.equal(await gesperrt(feld), true, titel);
    assert.equal(await seite.werte(`document.querySelector('#wieder-oeffnen') !== null`), true, `${titel}: Karte erklärt die Sperre`);
    await zurueck();
  }
  await oeffne('Personen');
  await seite.tippe('#wieder-oeffnen');
  await seite.warte(`document.querySelector('#wieder-oeffnen') === null`);
  assert.equal(await seite.text('h1'), 'Personen');
  assert.equal(await gesperrt('#person-hinzufuegen'), false);
  await zurueck();
  assert.equal(await gesperrt('#reise-name'), false);
});

test('viele lange Namen passen in die Breite, eine unbekannte Seite zeigt die Liste', async () => {
  const { seite } = edge;
  await oeffne('Personen');
  for (const [i, name] of ['Maximiliane-Charlotte von Hohenfels', 'Bartholomäus Oberhuber-Zwiesel'].entries()) {
    await seite.fuelle('#person-name', name);
    await seite.tippe('#person-hinzufuegen');
    await seite.warte(`document.querySelectorAll('#personen li').length === ${5 + i}`);
  }
  await seite.werte(`location.hash = 'einstellungen/gibt-es-nicht'`);
  await seite.warteAufText('h1', 'Einstellungen');
  assert.equal((await zeilen()).length, 3);
  assert.ok(await seite.werte('document.documentElement.scrollWidth <= innerWidth'));
  assert.ok(await seite.werte(`[...document.querySelectorAll('#einstellungen-liste li')].every((e) => e.offsetHeight < 70)`), 'jede Zeile bleibt einzeilig');
  assert.deepEqual(seite.konsolenfehler, []);
});
