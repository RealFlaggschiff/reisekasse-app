// @ts-check
/** Durchgängiger Aufbau aller Seiten: fester Kopf mit Pfeil und Titel, unten die Leiste, Einstellungen der App und der Reise getrennt. */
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
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

/** @param {string} ziel @param {string} titel */
const gehe = async (ziel, titel) => {
  await edge.seite.werte(`location.hash = '${ziel}'`);
  await edge.seite.warteAufText('h1', titel);
};
const aktiv = () => edge.seite.text('nav.leiste [aria-current="page"]');
const ueberschriften = () => edge.seite.texte('.inhalt h2');
const LANG = 'Rundreise durch Skandinavien mit dem Nachtzug und der Fähre';

test('ohne Reise: Die Einstellungen der App und ihre Seiten sind schon erreichbar', async () => {
  const { seite } = edge;
  await seite.oeffne(server.url);
  await seite.warteAufText('h1', 'Erste Reise anlegen');
  assert.deepEqual(await seite.texte('nav.leiste button'), ['Reisen', 'Einstellungen']);
  assert.equal(await aktiv(), 'Reisen');
  await seite.tippe('nav.leiste button:last-child');
  await seite.warteAufText('h1', 'Einstellungen');
  assert.equal(await aktiv(), 'Einstellungen');
  assert.deepEqual(await ueberschriften(), ['Abgleich', 'Darstellung', 'Sicherung']);
  assert.equal(await seite.werte(`document.querySelector('#zurueck')`), null, 'zurück geht es über die Leiste');

  await seite.tippe('#abgleich-einrichten');
  await seite.warteAufText('h1', 'Zugang zu GitHub');
  await seite.tippe('#zurueck');
  await seite.warteAufText('h1', 'Einstellungen');
  await gehe('import', 'Reise importieren');
  await seite.tippe('#zurueck');
  await seite.warteAufText('h1', 'Einstellungen');
  await seite.tippe('#version');
  await seite.warteAufText('h1', 'Was ist neu?');
  await seite.tippe('#zurueck');
  await seite.warteAufText('h1', 'Einstellungen');
  await seite.tippe('nav.leiste button:first-child');
  await seite.warteAufText('h1', 'Erste Reise anlegen');
});

test('erste Reise: Der Knopf steht über der Leiste, die Eingabetaste im Namen meldet die fehlenden Personen', async () => {
  const { seite } = edge;
  const mass = await seite.werte(`(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    return { knopf: r('#reise-anlegen').bottom, leiste: r('nav.leiste').top };
  })()`);
  assert.ok(mass.knopf <= mass.leiste, `Knopf bis ${mass.knopf}, Leiste ab ${mass.leiste}`);
  await seite.fuelle('#reise-name', 'Probe');
  await seite.werte(`document.querySelector('#reise-name').focus()`);
  await seite.sende('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await seite.sende('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await seite.warte(`[...document.querySelectorAll('.fehler')].some((e) => e.textContent !== '')`);
  await reiseAnlegen(seite, LANG, ['Anna', 'Ben']);
});

test('Seiten einer Reise: Der Kopf mit Pfeil und Namen bleibt beim Scrollen stehen, darunter die Überschrift', async () => {
  const { seite } = edge;
  for (const [ziel, titel] of [['ausgaben', 'Ausgaben'], ['saldo', 'Saldo'], ['auswertung', 'Auswertung'], ['einstellungen', 'Einstellungen']]) {
    await gehe(String(ziel), String(titel));
    assert.equal(await seite.text('#reise-titel'), LANG, ziel);
    assert.equal(await aktiv(), titel);
    const mass = await seite.werte(`(() => {
      const kopf = document.querySelector('.kopfleiste');
      const fueller = document.createElement('div');
      fueller.style.height = '2000px';
      document.querySelector('.inhalt').append(fueller);
      window.scrollTo(0, 600);
      const r = kopf.getBoundingClientRect();
      const oben = document.elementFromPoint(195, r.top + 10);
      window.scrollTo(0, 0);
      fueller.remove();
      const name = document.querySelector('#reise-titel');
      return { top: r.top, hoehe: r.height, verdeckt: !kopf.contains(oben), zeilen: name.getClientRects().length, breite: document.documentElement.scrollWidth <= innerWidth };
    })()`);
    assert.equal(mass.top, 0, `${ziel}: Kopf steht oben`);
    assert.equal(mass.verdeckt, false, `${ziel}: nichts liegt über dem Kopf`);
    assert.ok(mass.hoehe < 70, `${ziel}: Der lange Name bleibt einzeilig (${mass.hoehe})`);
    assert.ok(mass.breite, `${ziel}: passt in die Breite`);
  }
});

test('Einstellungen der Reise und der App sind getrennt', async () => {
  const { seite } = edge;
  await gehe('einstellungen', 'Einstellungen');
  const reise = await ueberschriften();
  assert.deepEqual(reise, ['Reise', 'Weitere Währungen', 'Personen', 'Gemeinsames Konto', 'Reise abschließen', 'Ich bin']);
  assert.equal(await seite.werte(`document.querySelector('#version')`), null);
  await seite.tippe('#zurueck');
  await seite.warteAufText('h1', 'Reisen');
  assert.equal(await seite.werte(`document.querySelector('#zurueck')`), null);
  assert.deepEqual(await seite.texte('nav.leiste button'), ['Reisen', 'Einstellungen']);
  await seite.tippe('nav.leiste button:last-child');
  await seite.warteAufElement('#version');
  assert.deepEqual(await ueberschriften(), ['Abgleich', 'Darstellung', 'Sicherung']);
  assert.equal(await seite.werte(`document.querySelector('#reise-titel')`), null);
});

test('Formulare: Der Pfeil führt dorthin zurück, woher man kam, statt „Abbrechen“', async () => {
  const { seite } = edge;
  const abbrechen = `[...document.querySelectorAll('button')].some((b) => b.textContent === 'Abbrechen')`;
  await gehe('reisen', 'Reisen');
  await seite.tippe('#neue-reise');
  await seite.warteAufText('h1', 'Neue Reise');
  assert.equal(await seite.werte(abbrechen), false);
  await seite.tippe('#zurueck');
  await seite.warteAufText('h1', 'Reisen');
  await gehe('ausgaben', 'Ausgaben');
  await seite.tippe('#neue-ausgabe');
  await seite.warteAufText('h1', 'Neue Ausgabe');
  assert.equal(await seite.text('#reise-titel'), LANG);
  assert.equal(await seite.werte(abbrechen), false);
  await seite.tippe('#zurueck');
  await seite.warteAufText('h1', 'Ausgaben');
  assert.deepEqual(seite.konsolenfehler, []);
});
