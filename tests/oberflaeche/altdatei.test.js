// @ts-check
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { starteEdge } from './edge.js';
import { starteServer } from '../../werkzeuge/server.js';

/** @type {Awaited<ReturnType<typeof starteEdge>>} */
let edge;
/** @type {Awaited<ReturnType<typeof starteServer>>} */
let server;

before(async () => {
  server = await starteServer();
  edge = await starteEdge();
  await edge.seite.oeffne(server.url);
  await edge.seite.warteAufElement('h1');
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

/** Liest den Text im Browser, weil nur er XML versteht. @param {string} text */
const auslesen = (text) =>
  edge.seite.werte(`import('./js/altdatei.js').then((m) => { try { return m.altdateiAuslesen(${JSON.stringify(text)}); } catch (f) { return f.name + ': ' + f.message; } })`);

test('XML der alten App wird mit Umlauten, Sonderzeichen und Empfängern gelesen', async () => {
  const xml =
    `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><Datapool><Options /><Crew><Crewmember Name="Mia" /><Crewmember Name="Jörg &amp; Co" /></Crew>` +
    `<Currencies BasicCurrency="€"><Currency Name="Kronen" EuroValue="11.25" /><Currency Name="€" EuroValue="1.0" /></Currencies>` +
    `<Transactions><Transaction Crewmember="Mia" Reason="Fähre &lt;b&gt; &quot;Nord&quot;" Ammount="48.5" Currency="€" Date="Jul 3, 2024 9:07:00 AM" Type="0" />` +
    `<Transaction Crewmember="Jörg &amp; Co" Reason="" Ammount="225.0" Currency="Kronen" Date="Jul 4, 2024 1:00:00 PM" Type="0"><Receiver Crewmember="Mia" /></Transaction></Transactions></Datapool>`;
  assert.deepEqual(await auslesen(xml), {
    basis: '€',
    waehrungen: [{ name: 'Kronen', wert: '11.25' }, { name: '€', wert: '1.0' }],
    personen: ['Mia', 'Jörg & Co'],
    buchungen: [
      { von: 'Mia', text: 'Fähre <b> "Nord"', betrag: '48.5', waehrung: '€', zeitpunkt: 'Jul 3, 2024 9:07:00 AM', art: '0', fuer: [] },
      { von: 'Jörg & Co', text: '', betrag: '225.0', waehrung: 'Kronen', zeitpunkt: 'Jul 4, 2024 1:00:00 PM', art: '0', fuer: ['Mia'] },
    ],
  });
});

test('fremde und kaputte Dateien werden verständlich abgelehnt', async () => {
  const faelle = ['', 'kein XML', '{"a":1}', '<Datapool><Crew>', '<html><body/></html>', '<!DOCTYPE d [<!ENTITY a "b">]><Datapool>&a;</Datapool>'];
  for (const text of faelle) {
    assert.equal(await auslesen(text), 'ImportFehler: Diese Datei ist kein Export der alten App.', text);
  }
  assert.deepEqual(edge.seite.konsolenfehler, []);
});
