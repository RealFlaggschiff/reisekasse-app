// @ts-check
/** Version in den Einstellungen und der Hinweis, wenn im Hintergrund eine neue geladen wurde. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { starteEdge } from './edge.js';
import { reiseAnlegen } from './hilfen.js';
import { tagKurz } from '../../app/js/datum.js';
import { VERSION } from '../../app/js/version.js';
import { VERSIONEN } from '../../app/js/versionen.js';
import { starteServer } from '../../werkzeuge/server.js';

/** @type {Awaited<ReturnType<typeof starteEdge>>} */
let edge;
/** @type {Awaited<ReturnType<typeof starteServer>>} */
let server;
/** Version, die der Server ausliefert; so lässt sich ein Hochladen nachstellen. */
let ausgeliefert = VERSION;
/** Eine Datei der App fehlt auf dem Server, die neue Version lässt sich also nicht vollständig laden. */
let unvollstaendig = false;

const HINWEIS = '#neue-version';
const VERSIONSZEILE = `document.querySelector('#version .leise')?.innerText`;

/** Wartet auf die Antwort der Suche oben auf „Was ist neu?“. @param {string} titel @param {string} zusatz */
const warteAufSuche = (titel, zusatz) =>
  edge.seite.warte(`document.querySelector('#update-stand')?.innerText === ${JSON.stringify(`${titel}\n${zusatz}`)}`, 10000);
const ERNEUT = `document.querySelector('#update-erneut')?.offsetParent != null`;

before(async () => {
  server = await starteServer(0, '/', (pfad, text) => {
    if (unvollstaendig && pfad === '/js/kasse.js') throw Object.assign(new Error('fehlt'), { code: 'ENOENT' });
    return pfad === '/sw.js' || pfad === '/js/version.js' ? text.replace(`'${VERSION}'`, `'${ausgeliefert}'`) : text;
  });
  edge = await starteEdge();
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

test('Ganz unten in den Einstellungen der App steht die Version, beim ersten Start ohne Hinweis', async () => {
  const { seite } = edge;
  await seite.oeffne(server.url);
  await seite.warte('navigator.serviceWorker.controller !== null', 10000);
  await reiseAnlegen(seite, 'Rom', ['Anna', 'Ben']);
  await seite.werte(`location.hash = 'app-einstellungen'`);
  await seite.warteAufElement('#version');
  assert.equal(await seite.werte(VERSIONSZEILE), `Version ${VERSION} ›`);
  assert.equal(await seite.werte(`document.querySelector('.inhalt').lastElementChild.contains(document.querySelector('#version'))`), true);
  assert.equal(await seite.werte(`document.querySelector('${HINWEIS}')`), null);
});

test('„Was ist neu?“ zeigt alle Versionen, die installierte ist markiert, und führt zurück', async () => {
  const { seite } = edge;
  await seite.tippe('#version');
  await seite.warteAufText('h1', 'Was ist neu?');
  assert.equal(await seite.text('nav.leiste [aria-current="page"]'), 'Einstellungen');
  assert.deepEqual(await seite.texte('.version-karte h2'), VERSIONEN.map((v) => `Version ${v.version}`));
  assert.deepEqual(await seite.texte('.version-karte .version-tag'), VERSIONEN.map((v) => tagKurz(v.vom)));
  assert.deepEqual(await seite.texte('.version-karte li'), VERSIONEN.flatMap((v) => v.neu));
  assert.deepEqual(await seite.texte('.version-karte .schild'), ['installiert']);
  assert.equal(await seite.werte(`document.querySelector('.version-karte').querySelector('.schild') !== null`), true, 'die neueste ist installiert');
  await warteAufSuche('Du hast die neueste Version', `Version ${VERSION} · eben geprüft`);
  assert.equal(await seite.werte(ERNEUT), true);
  assert.equal(await seite.werte(`document.querySelector('${HINWEIS}')`), null);
  assert.equal(await seite.werte('document.documentElement.scrollWidth <= innerWidth'), true);
  await seite.tippe('#zurueck');
  await seite.warteAufText('h1', 'Einstellungen');
});

test('Beim Neustart ohne neue Version kommt kein Hinweis', async () => {
  const { seite } = edge;
  await seite.neuLaden();
  await seite.warteAufElement('#version');
  await new Promise((f) => setTimeout(f, 700));
  assert.equal(await seite.werte(`document.querySelector('${HINWEIS}')`), null);
});

test('Nach dem Hochladen: Der Start zeigt noch die alte Version, der Hinweis bringt die neue', async () => {
  const { seite } = edge;
  ausgeliefert = '9.8.7';
  await seite.neuLaden();
  await seite.warte(`document.querySelector('${HINWEIS}') !== null`, 10000);
  assert.match(await seite.werte(VERSIONSZEILE), new RegExp(`^Version ${VERSION.replaceAll('.', '\\.')} `), 'es läuft noch die alte');
  assert.match(await seite.werte(`document.querySelector('${HINWEIS}').innerText`), /Neue Version 9\.8\.7 geladen/);

  const abstand = await seite.werte(`(() => {
    window.scrollTo(0, 400);
    const unten = document.querySelector('${HINWEIS}').getBoundingClientRect().bottom;
    const kopf = document.querySelector('.kopfleiste').getBoundingClientRect().top;
    window.scrollTo(0, 0);
    return kopf - unten;
  })()`);
  assert.ok(Math.abs(abstand) <= 1, `der Kopf steht direkt unter dem Hinweis, Abstand ${abstand}`);

  await seite.werte(`location.hash = 'saldo'`);
  await seite.warte(`document.querySelector('nav [aria-current=page]')?.innerText === 'Saldo'`);
  assert.equal(await seite.werte(`document.querySelectorAll('${HINWEIS}').length`), 1, 'er bleibt beim Wechsel der Ansicht');
  await seite.werte(`location.hash = 'app-einstellungen'`);
  await seite.warteAufElement('#version');

  await seite.tippe(`${HINWEIS} button`);
  await seite.warte(`${VERSIONSZEILE}?.startsWith('Version 9.8.7 ')`, 10000);
  await new Promise((f) => setTimeout(f, 700));
  assert.equal(await seite.werte(`document.querySelector('${HINWEIS}')`), null);
});

test('Die offene App findet eine neue Version auch, wenn man nur zu ihr zurückkehrt; Eingaben bleiben stehen', async () => {
  const { seite } = edge;
  await seite.werte(`location.hash = 'neu'`);
  await seite.fuelle('#beschreibung', 'Pizza');
  ausgeliefert = '9.9.0';
  await seite.werte(`document.dispatchEvent(new Event('visibilitychange'))`);
  await seite.warte(`document.querySelector('${HINWEIS}') !== null`, 10000);
  assert.equal(await seite.werte(`document.querySelector('#beschreibung').value`), 'Pizza');

  ausgeliefert = '9.9.1';
  await seite.werte(`document.dispatchEvent(new Event('visibilitychange'))`);
  await seite.warte(`document.querySelector('${HINWEIS}')?.innerText.includes('9.9.1')`, 10000);
  assert.equal(await seite.werte(`document.querySelectorAll('${HINWEIS}').length`), 1, 'der Hinweis steht nur einmal da');
});

test('„Was ist neu?“ sagt beim Öffnen und nach „Erneut“, ob es eine neuere Version gibt', async () => {
  const { seite } = edge;
  await seite.werte(`location.hash = 'versionen'`);
  await warteAufSuche('Version 9.9.1 ist da', 'Installiert ist 9.8.7');
  assert.equal(await seite.werte(ERNEUT), false, 'jetzt hilft nur „Neu starten“');
  await seite.tippe(`${HINWEIS} button`);
  await warteAufSuche('Du hast die neueste Version', 'Version 9.9.1 · eben geprüft');

  ausgeliefert = '9.9.2';
  unvollstaendig = true;
  await seite.tippe('#update-erneut');
  await warteAufSuche('Keine Verbindung', 'Bitte später noch einmal versuchen.');
  assert.equal(await seite.werte(`document.querySelector('${HINWEIS}')`), null, 'halb geladen gilt nicht');

  unvollstaendig = false;
  await seite.tippe('#update-erneut');
  await warteAufSuche('Version 9.9.2 ist da', 'Installiert ist 9.9.1');
  await seite.warte(`document.querySelector('${HINWEIS}')?.innerText.includes('9.9.2')`);
  await seite.tippe(`${HINWEIS} button`);
  await warteAufSuche('Du hast die neueste Version', 'Version 9.9.2 · eben geprüft');
});

test('„Was ist neu?“ widerspricht dem Hinweis nicht, wenn die neue Version erst später kommt', async () => {
  const { seite } = edge;
  ausgeliefert = '9.9.3';
  await seite.werte(`document.dispatchEvent(new Event('visibilitychange'))`);
  await seite.warte(`document.querySelector('${HINWEIS}')?.innerText.includes('9.9.3')`, 10000);
  await warteAufSuche('Version 9.9.3 ist da', 'Installiert ist 9.9.2');
  await seite.tippe(`${HINWEIS} button`);
  await warteAufSuche('Du hast die neueste Version', 'Version 9.9.3 · eben geprüft');

  // Die Suche ist gescheitert, geladen wird danach im Hintergrund doch noch.
  ausgeliefert = '9.9.4';
  unvollstaendig = true;
  await seite.tippe('#update-erneut');
  await warteAufSuche('Keine Verbindung', 'Bitte später noch einmal versuchen.');
  unvollstaendig = false;
  await seite.werte('navigator.serviceWorker.getRegistration().then((a) => a.update()).then(() => true)');
  await warteAufSuche('Version 9.9.4 ist da', 'Installiert ist 9.9.3');
  await seite.tippe(`${HINWEIS} button`);
  await warteAufSuche('Du hast die neueste Version', 'Version 9.9.4 · eben geprüft');
});

test('Ohne Netz bleibt die Suche im Hintergrund still, „Was ist neu?“ sagt es', async () => {
  const { seite } = edge;
  await server.schliessen();
  await seite.werte(`document.dispatchEvent(new Event('visibilitychange'))`);
  await new Promise((f) => setTimeout(f, 700));
  assert.deepEqual(seite.konsolenfehler, []);
  await seite.tippe('#update-erneut');
  await warteAufSuche('Keine Verbindung', 'Bitte später noch einmal versuchen.');
  assert.equal(await seite.werte(ERNEUT), true);
});
