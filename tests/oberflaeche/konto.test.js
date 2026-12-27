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
  await reiseAnlegen(edge.seite, 'Wochenende am See', ['Mia', 'Jonas', 'Lena']);
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

/** @param {string} ansicht @param {string} da */
async function gehe(ansicht, da) {
  await edge.seite.werte(`location.hash = ${JSON.stringify(ansicht)}`);
  await edge.seite.warteAufElement(da);
}
/** @param {string} betrag @param {string} wofuer @param {string} wer */
async function ausgabe(betrag, wofuer, wer) {
  const { seite } = edge;
  await gehe('ausgaben', '#neue-ausgabe');
  await seite.tippe('#neue-ausgabe');
  await seite.fuelle('#betrag', betrag);
  await seite.fuelle('#beschreibung', wofuer);
  await chipTippen(seite, '#bezahlt-von', wer);
  await seite.tippe('#speichern');
  await seite.warteAufElement('#ausgaben');
}
const chips = (/** @type {string} */ bereich) => edge.seite.texte(`${bereich} .chip`);
const einzeilig = (/** @type {string} */ auswahl) =>
  edge.seite.werte(`[...document.querySelectorAll(${JSON.stringify(auswahl)})].map((e) => e.innerText.replace(/\\s+/g, ' ').trim())`);
const KARTEN = '#ueberweisungen .ueberweisung .kopf';

test('Einrichten: mindestens zwei Inhaber, danach Ein und Aus', async () => {
  const { seite } = edge;
  await ausgabe('300', 'Haus', 'Lena');
  await seite.tippe('#neue-ausgabe');
  await seite.warteAufElement('#bezahlt-von');
  assert.deepEqual(await chips('#bezahlt-von'), ['Mia', 'Jonas', 'Lena'], 'ohne Konto wie bisher');

  await gehe('einstellungen/konto', '#konto');
  assert.deepEqual(await gewaehlt(seite, '#konto-inhaber'), []);
  await chipTippen(seite, '#konto-inhaber', 'Mia');
  assert.equal(await seite.werte('document.querySelector("#konto-einschalten").disabled'), true);
  await chipTippen(seite, '#konto-inhaber', 'Jonas');
  assert.equal(await seite.text('#konto-hinweis'), 'Zahlungen davon zählen für Mia und Jonas zu gleichen Teilen.');
  await seite.tippe('#konto-einschalten');
  await seite.warteAufElement('#konto-ein');
  assert.deepEqual(await gewaehlt(seite, '#konto-ein'), ['Ein']);
  assert.equal(await seite.text('#konto-wem'), 'Gehört Mia und Jonas');
});

test('Erfassen: Konto als Zahler, steht so in der Liste und bleibt vorbelegt', async () => {
  const { seite } = edge;
  await ausgabe('90', 'Supermarkt', 'Gemeinsames Konto');
  assert.match((await einzeilig('#ausgaben .buchung')).join('\n'), /Supermarkt \d\d:\d\d · Gemeinsames Konto · für alle 90,00 €/);
  await seite.tippe('#neue-ausgabe');
  await seite.warteAufElement('#bezahlt-von');
  assert.deepEqual(await gewaehlt(seite, '#bezahlt-von'), ['Gemeinsames Konto']);
  assert.equal(await seite.text('#konto-zahlt'), 'Zählt für Mia und Jonas zu gleichen Teilen.');
  assert.deepEqual(await chips('#fuer'), ['Mia', 'Jonas', 'Lena'], 'das Konto ist kein Teilnehmer');
  await chipTippen(seite, '#bezahlt-von', 'Mia');
  assert.equal(await seite.werte('document.querySelector("#konto-zahlt").hidden'), true);
});

test('Saldo: umschalten, vom Konto ausgleichen, Rest unter den Inhabern vom Konto', async () => {
  const { seite } = edge;
  await ausgabe('60', 'Tanken', 'Mia');
  await gehe('saldo', '#ueberweisungen');
  assert.deepEqual(await gewaehlt(seite, '#ausgleich-weg'), ['Einzeln']);
  assert.deepEqual(await einzeilig(KARTEN), ['Mia → Lena 45,00 €', 'Jonas → Lena 105,00 €']);
  await chipTippen(seite, '#ausgleich-weg', 'Gemeinsames Konto');
  assert.deepEqual(await einzeilig(KARTEN), ['Gemeinsames Konto → Lena 150,00 €', 'Jonas → Mia 30,00 €']);
  assert.deepEqual(await einzeilig('#ueberweisungen .erklaerung'), ['Für Mia und Jonas zusammen', 'Bleibt zwischen euch beiden offen']);
  assert.match(decodeURIComponent(await seite.werte('document.querySelector("#per-mail").href')), /Gemeinsames Konto → Lena: 150,00/);

  await seite.tippe('.ueberweisung .bezahlt');
  assert.equal(await seite.text('.ueberweisung .bezahlt'), 'Vom gemeinsamen Konto überwiesen? Ja, erfassen');
  await seite.tippe('.ueberweisung .bezahlt');
  await seite.warte(`document.querySelectorAll(${JSON.stringify(KARTEN)}).length === 1`);
  assert.deepEqual(await einzeilig(KARTEN), ['Jonas → Mia 30,00 €'], 'die Wahl bleibt nach dem Erfassen');

  assert.match(await seite.text('#ueberweisungen .innen'), /60,00 €/);
  await seite.tippe('.ueberweisung .vom-konto');
  await seite.tippe('.ueberweisung .vom-konto');
  await seite.warteAufElement('#quitt');
  assert.deepEqual(await einzeilig('#salden .betrag-spalte'), ['0,00 €', '0,00 €', '0,00 €']);
});

test('Umschalten im Saldo springt nicht und lässt die Wahl beim Teilen stehen', async () => {
  const { seite } = edge;
  await ausgabe('60', 'Eis', 'Lena');
  await gehe('saldo', '#ausgleich-weg');
  await chipTippen(seite, '#teilen-umfang', 'Mit allen Ausgaben');
  await seite.werte('window.scrollTo(0, 150)');
  const stelle = await seite.werte('scrollY');
  assert.ok(stelle > 0);
  const mail = async () => decodeURIComponent(await seite.werte('document.querySelector("#per-mail").href'));
  for (const [wahl, erste] of /** @type {const} */ ([['Einzeln', 'Mia → Lena 20,00 €'], ['Gemeinsames Konto', 'Gemeinsames Konto → Lena 40,00 €']])) {
    await seite.werte(`[...document.querySelectorAll('#ausgleich-weg .chip')].find((c) => c.textContent === '${wahl}').click()`);
    assert.equal((await einzeilig(KARTEN))[0], erste);
    assert.deepEqual(await gewaehlt(seite, '#ausgleich-weg'), [wahl]);
    assert.equal(await seite.werte('scrollY'), stelle);
    assert.deepEqual(await gewaehlt(seite, '#teilen-umfang'), ['Mit allen Ausgaben']);
    assert.match(await mail(), new RegExp(`So wird ausgeglichen\\s+${wahl === 'Einzeln' ? 'Mia' : 'Gemeinsames Konto'} → Lena[^]*Verbraucht`));
  }
  assert.equal((await seite.text('#ausgleich-anzahl')).trim(), '(1 Überweisung)');
});

test('Saldo einer Person: ihr Teil und die Zahlungen vom Konto', async () => {
  const { seite } = edge;
  await seite.tippe('#salden li:nth-child(2) button');
  await seite.warteAufElement('#bezahlt');
  assert.match((await einzeilig('#bezahlt li')).join('\n'), /Supermarkt .* · Hälfte von 90,00 €, gemeinsames Konto 45,00 €/);
  assert.match((await einzeilig('#zahlungen li')).join('\n'), /an Mia .*\+30,00 €/);
});

test('Ausgabe bearbeiten: Nach dem Ausschalten bleibt das Konto bei früheren Ausgaben', async () => {
  const { seite } = edge;
  await gehe('einstellungen/konto', '#konto-ein');
  await chipTippen(seite, '#konto-ein', 'Aus');
  await seite.warte('document.querySelector("#konto-ein [aria-pressed=true]")?.textContent === "Aus"');
  await gehe('saldo', '#salden');
  assert.equal(await seite.werte('document.querySelector("#ausgleich-weg")'), null);
  await gehe('ausgaben', '#neue-ausgabe');
  await seite.tippe('#neue-ausgabe');
  await seite.warteAufElement('#bezahlt-von');
  assert.deepEqual(await chips('#bezahlt-von'), ['Mia', 'Jonas', 'Lena']);
  await gehe('ausgaben', '#neue-ausgabe');
  const index = await seite.werte(`[...document.querySelectorAll('#ausgaben .buchung')].findIndex((e) => e.innerText.includes('Supermarkt'))`);
  await seite.werte(`document.querySelectorAll('#ausgaben .buchung')[${index}].click()`);
  await seite.warteAufText('h1', 'Ausgabe bearbeiten');
  assert.deepEqual(await gewaehlt(seite, '#bezahlt-von'), ['Gemeinsames Konto']);
  await seite.tippe('#speichern');
  await seite.warteAufElement('#ausgaben');
  assert.match((await einzeilig('#ausgaben .buchung')).join('\n'), /Supermarkt .*Gemeinsames Konto/);
});

test('Zahlung vom Konto bearbeiten: Von und An sind richtig gewählt', async () => {
  const { seite } = edge;
  await seite.werte(`[...document.querySelectorAll('#ausgaben .buchung.zahlung')].find((e) => e.innerText.includes('Lena')).click()`);
  await seite.warteAufText('h1', 'Zahlung bearbeiten');
  assert.deepEqual(await gewaehlt(seite, '#bezahlt-von'), ['Gemeinsames Konto']);
  assert.deepEqual(await gewaehlt(seite, '#fuer'), ['Lena']);
  assert.deepEqual(await chips('#fuer'), ['Mia', 'Jonas', 'Lena']);
});

test('neue Reise mit denselben: aus, Inhaber bekannt, mit einem Tipp an und änderbar; allein gibt es keins', async () => {
  const { seite } = edge;
  await gehe('reisen', '#neue-reise');
  await seite.tippe('#neue-reise');
  for (const name of ['Mia', 'Jonas', 'Lena']) await chipTippen(seite, '#fruehere-personen', `+ ${name}`);
  await reiseAnlegen(seite, 'Rom', []);
  await gehe('einstellungen/konto', '#konto-ein');
  assert.deepEqual(await gewaehlt(seite, '#konto-ein'), ['Aus']);
  await chipTippen(seite, '#konto-ein', 'Ein');
  await seite.warte('document.querySelector("#konto-ein [aria-pressed=true]")?.textContent === "Ein"');
  await seite.tippe('#konto-aendern');
  assert.deepEqual(await gewaehlt(seite, '#konto-inhaber'), ['Mia', 'Jonas']);
  await chipTippen(seite, '#konto-inhaber', 'Lena');
  await seite.tippe('#konto-einschalten');
  await seite.warteAufText('#konto-wem', 'Gehört Mia, Jonas und Lena');

  await gehe('reisen', '#neue-reise');
  await seite.tippe('#neue-reise');
  await reiseAnlegen(seite, 'Allein', ['Nora']);
  await gehe('einstellungen', '#einstellungen-liste');
  assert.ok(!(await seite.text('#einstellungen-liste')).includes('Gemeinsames Konto'));
  await gehe('einstellungen/konto', '#einstellungen-liste');
  assert.equal(await seite.werte('document.querySelector("#konto")'), null);
  assert.deepEqual(seite.konsolenfehler, []);
});
