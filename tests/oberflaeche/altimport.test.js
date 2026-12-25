// @ts-check
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { starteEdge } from './edge.js';
import { chipTippen, gewaehlt, reiseAnlegen, waehrungWaehlen } from './hilfen.js';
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

const XML =
  `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><Datapool><Options /><Crew><Crewmember Name="Mia" /><Crewmember Name="Jonas" /></Crew>` +
  `<Currencies BasicCurrency="€"><Currency Name="Krone" EuroValue="11.25" /><Currency Name="€" EuroValue="1.0" /></Currencies><Transactions>` +
  `<Transaction Crewmember="Mia" Reason="Fähre" Ammount="30.0" Currency="€" Date="Jul 3, 2024 9:07:00 AM" Type="0" />` +
  `<Transaction Crewmember="Jonas" Reason="Benzin" Ammount="225.0" Currency="Krone" Date="Jul 5, 2024 1:00:00 PM" Type="0" />` +
  `<Transaction Crewmember="Mia" Reason="&lt;b&gt;Eis" Ammount="4.0" Currency="€" Date="5.7.2024" Type="0" /></Transactions></Datapool>`;

/**
 * Wählt eine Datei, als hätte man sie im Dateidialog ausgesucht.
 * @param {string} text
 * @param {string} [name]
 */
const dateiWaehlen = (text, name = 'Trip_Schweden.xml') =>
  edge.seite.werte(`(() => {
    const feld = document.querySelector('#import-datei');
    const liste = new DataTransfer();
    liste.items.add(new File([${JSON.stringify(text)}], ${JSON.stringify(name)}, { type: 'text/xml' }));
    feld.files = liste.files;
    feld.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);

const zuEinstellungen = async () => {
  await edge.seite.werte(`location.hash = 'app-einstellungen'`);
  await edge.seite.warteAufElement('#import-waehlen');
};
const gesperrt = () => edge.seite.werte(`document.querySelector('#import-uebernehmen').disabled`);

test('Knopf steht nur in den Einstellungen der App; eine fremde Datei wird abgelehnt', async () => {
  const { seite } = edge;
  await seite.oeffne(server.url);
  await seite.warteAufElement('#reise-name');
  assert.equal(await seite.werte(`document.querySelector('#import-waehlen')`), null);
  await reiseAnlegen(seite, 'Alpen', ['Mia', 'Ben']);
  await zuEinstellungen();
  await dateiWaehlen('Einkaufsliste: Brot');
  await seite.warteAufText('#import-fehler', 'Diese Datei ist kein Export der alten App.');
  assert.equal(await seite.text('h1'), 'Einstellungen');
});

test('Zuordnung auf einer Seite: Währung nachfragen, Personen vorschlagen, Vorschau mit Salden', async () => {
  const { seite } = edge;
  await dateiWaehlen(XML);
  await seite.warteAufText('h1', 'Reise importieren');
  assert.equal(await seite.werte(`document.querySelector('#import-name').value`), 'Schweden');
  assert.equal(await seite.text('#import-waehrung-0'), 'EUR – Euro');
  assert.equal(await seite.text('#import-waehrung-1'), 'Bitte wählen');
  assert.equal(await seite.text('#import-vorschau'), 'Bitte die Währung für „Krone“ wählen.');
  assert.equal(await gesperrt(), true);
  const personen = `[...document.querySelectorAll('#import-personen select')].map((s) => s.selectedOptions[0].textContent)`;
  assert.deepEqual(await seite.werte(personen), ['Mia', 'neu anlegen']);

  await waehrungWaehlen(seite, '#import-waehrung-1', 'SEK');
  await seite.warteAufElement('#import-summe');
  const summe = await seite.text('#import-summe');
  for (const teil of ['2 Ausgaben', '50,00 €', '+5,00 €', '-5,00 €']) assert.ok(summe.includes(teil), `${teil} in ${summe}`);
  assert.match(await seite.text('#import-uebersprungen'), /1 Buchung wird übersprungen:\s+<b>Eis: Datum „5\.7\.2024“ ist nicht lesbar/);
  assert.equal(await gesperrt(), false);

  for (const width of [320, 360, 390]) {
    await seite.sende('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 2, mobile: true });
    assert.ok(await seite.werte('document.documentElement.scrollWidth <= innerWidth'), `passt in ${width} px`);
  }
});

test('zwei Namen für eine Person werden sofort gemeldet', async () => {
  const { seite } = edge;
  const mia = await seite.werte(`document.querySelector('#import-personen li:nth-child(1) select').value`);
  await seite.waehle('#import-personen li:nth-child(2) select', mia);
  assert.equal(await seite.text('#import-vorschau'), '„Mia“ und „Jonas“ sind derselben Person zugeordnet.');
  assert.equal(await gesperrt(), true);
  await seite.waehle('#import-personen li:nth-child(2) select', '');
  await seite.warteAufElement('#import-summe');
});

test('importieren: Reise steht abgeschlossen in der Übersicht, auch nach dem Neuladen', async () => {
  const { seite } = edge;
  await seite.fuelle('#import-name', ' ');
  await seite.tippe('#import-uebernehmen');
  await seite.warte(`document.querySelector('#import-uebernehmen + .fehler').textContent === 'Die Reise braucht einen Namen.'`);
  await seite.fuelle('#import-name', 'Schweden 2024');
  assert.deepEqual(await gewaehlt(seite, '#import-abschliessen'), ['Ja']);
  await seite.tippe('#import-uebernehmen');
  await seite.warteAufText('h1', 'Reise importiert');
  assert.match(await seite.text('#app .karte'), /^Schweden 2024\s+2 Ausgaben, die Kategorien sind automatisch gewählt/);
  await seite.tippe('#import-spaeter');
  await seite.warteAufText('h1', 'Reisen');
  for (const neu of [false, true]) {
    if (neu) await seite.neuLaden();
    await seite.warteAufElement('#reisen-liste');
    assert.deepEqual(await seite.texte('#reisen-liste .reise-name'), ['Alpen', 'Schweden 2024']);
    assert.deepEqual(await seite.texte('#reisen-liste .schild'), ['Läuft', 'Abgeschlossen']);
  }
  await seite.tippe('#reisen-liste li:nth-child(2) button');
  await seite.warteAufElement('#ausgaben .buchung');
  assert.match(await seite.text('#ausgaben'), /Benzin[\s\S]*Fähre/);
});

test('noch einmal: Warnung vor doppelten Ausgaben, ohne Abschluss importieren', async () => {
  const { seite } = edge;
  await zuEinstellungen();
  await dateiWaehlen(XML.replaceAll('Krone', 'Kuna'), 'Trip_Kroatien (1).xml');
  await seite.warteAufElement('#import-doppelt');
  assert.equal(await seite.werte(`document.querySelector('#import-waehrung-1').value`), 'HRK');
  assert.equal(await seite.text('#import-doppelt'), 'In der Reise „Schweden 2024“ stehen schon 2 dieser Ausgaben. Der Import legt sie noch einmal an.');
  assert.equal(await seite.text('#import-uebernehmen'), 'Trotzdem importieren');
  await chipTippen(seite, '#import-abschliessen', 'Nein');
  await seite.tippe('#import-uebernehmen');
  await seite.tippe('#import-kategorien');
  await seite.warteAufText('h1', 'Kategorien prüfen');
  assert.equal(await seite.text('#reise-titel'), 'Kroatien');
  await seite.werte(`location.hash = 'reisen'`);
  await seite.warteAufText('h1', 'Reisen');
  // Beide Reisen haben denselben Beginn; ihre Reihenfolge ist egal.
  assert.deepEqual((await seite.texte('#reisen-liste .schild')).sort(), ['Abgeschlossen', 'Läuft', 'Läuft']);
});

test('abbrechen, und nach dem Neuladen fragt die Seite wieder nach der Datei', async () => {
  const { seite } = edge;
  await zuEinstellungen();
  await dateiWaehlen(XML);
  await seite.warteAufElement('#import-name');
  await seite.neuLaden();
  await seite.warteAufText('h1', 'Reise importieren');
  await seite.warteAufElement('#import-waehlen');
  await dateiWaehlen(XML);
  await seite.warteAufElement('#import-name');
  await seite.tippe('#zurueck');
  await seite.warteAufText('h1', 'Einstellungen');
  assert.deepEqual(seite.konsolenfehler, []);
});

test('Handy, dessen Browser den Quetzal nicht kennt: erkannt, auffindbar und importiert', async () => {
  const { seite } = edge;
  // So antwortet Chrome für Android: kürzere Liste, und statt des Namens nur das Kürzel.
  await seite.sende('Page.addScriptToEvaluateOnNewDocument', {
    source: `{
      const werte = Intl.supportedValuesOf.bind(Intl);
      Intl.supportedValuesOf = (art) => (art === 'currency' ? ['EUR', 'USD', 'CHF', 'GBP', 'THB'] : werte(art));
      const Namen = Intl.DisplayNames;
      Intl.DisplayNames = class extends Namen {
        of(code) { return /^[A-Z]{3}$/.test(code) ? code : super.of(code); }
      };
    }`,
  });
  await seite.neuLaden();
  await zuEinstellungen();
  await dateiWaehlen(XML.replaceAll('"Krone"', '"Quetzal"').replaceAll('2024', '2023'), 'Trip_Antigua.xml');
  await seite.warteAufText('h1', 'Reise importieren');
  assert.equal(await seite.text('#import-waehrung-1'), 'GTQ – Guatemaltekischer Quetzal');
  await seite.tippe('#import-waehrung-1');
  await seite.fuelle('#import-waehrung-1-suche input', 'Guatemala');
  assert.deepEqual(await seite.texte('#import-waehrung-1-suche .zeilenknopf'), ['GTQ Guatemaltekischer Quetzal']);
  await seite.tippe('#import-waehrung-1-suche button[data-code="GTQ"]');
  await seite.tippe('#import-uebernehmen');
  await seite.warteAufElement('#import-fertig');
  assert.deepEqual(seite.konsolenfehler, []);
});
