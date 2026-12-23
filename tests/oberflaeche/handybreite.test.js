// @ts-check
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { starteEdge } from './edge.js';
import { starteServer } from '../../werkzeuge/server.js';

/** @type {Awaited<ReturnType<typeof starteEdge>>} */
let edge;
/** @type {Awaited<ReturnType<typeof starteServer>>} */
let server;

/** Legt eine erfundene Reise mit genug Ausgaben zum Scrollen direkt über die Kasse der App an. */
const BEISPIELDATEN = `(async () => {
  const { datenbankOeffnen } = await import('./js/datenbank.js');
  const { kasseLaden } = await import('./js/kasse.js');
  const kasse = await kasseLaden(await datenbankOeffnen(), { jetzt: () => new Date(), neueId: () => crypto.randomUUID() });
  const reise = await kasse.reiseAnlegen({ name: 'Testreise', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }] });
  const [anna, ben] = kasse.personenDerReise(reise).map((p) => p.id);
  for (let i = 1; i <= 15; i++) {
    await kasse.buchungSpeichern({ art: 'ausgabe', reiseId: reise.id, beschreibung: 'Pizza ' + i, betrag: 1000 + i, bezahltVon: anna, fuerPersonen: [anna, ben], datum: '2026-12-' + String(i).padStart(2, '0') });
  }
  return true;
})()`;

const ANSICHTEN = ['reisen', 'ausgaben', 'neu', 'saldo', 'auswertung', 'einstellungen', 'reise-neu'];
const HOEHE = 740;

before(async () => {
  server = await starteServer();
  edge = await starteEdge();
  await edge.seite.oeffne(server.url);
  await edge.seite.warteAufElement('#reise-name');
  await edge.seite.werte(BEISPIELDATEN);
  await edge.seite.neuLaden();
  await edge.seite.warteAufElement('#neue-ausgabe');
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

// 360 Pixel haben viele Android-Handys, 320 die schmalsten iPhones.
for (const breite of [320, 360, 390]) {
  test(`bei ${breite} Pixeln passt jede Ansicht in die Breite, und die Leiste unten bleibt beim Scrollen sichtbar`, async () => {
    const { seite } = edge;
    await seite.sende('Emulation.setDeviceMetricsOverride', { width: breite, height: HOEHE, deviceScaleFactor: 2, mobile: true });
    for (const ansicht of ANSICHTEN) {
      await seite.werte(`location.hash = '${ansicht}'`);
      await seite.warte(`document.querySelector('#app > .inhalt, #app > form') !== null && document.documentElement.scrollWidth > 0`);
      await seite.werte('new Promise((fertig) => requestAnimationFrame(() => requestAnimationFrame(() => fertig(true))))');
      const mass = await seite.werte(`(() => {
        window.scrollTo(0, 100);
        const leiste = document.querySelector('nav.leiste');
        const knoepfe = [...(leiste?.children ?? [])];
        const ergebnis = {
          breite: document.documentElement.scrollWidth,
          leisteUnten: leiste ? Math.round(leiste.getBoundingClientRect().bottom) : null,
          abgeschnitten: knoepfe.filter((k) => k.scrollWidth > k.clientWidth).map((k) => k.textContent),
        };
        window.scrollTo(0, 0);
        return ergebnis;
      })()`);
      assert.ok(mass.breite <= breite, `${ansicht}: ${mass.breite} Pixel breit`);
      assert.deepEqual(mass.abgeschnitten, [], `${ansicht}: Text in der Leiste abgeschnitten`);
      if (mass.leisteUnten !== null) assert.ok(mass.leisteUnten <= HOEHE, `${ansicht}: Leiste endet bei ${mass.leisteUnten} von ${HOEHE}`);
    }
  });
}

test('aufgeklappte Ausgaben einer Kategorie stehen mittig in ihrer Zeile', async () => {
  const { seite } = edge;
  await seite.werte(`location.hash = 'auswertung'`);
  await seite.tippe('button.kategorie-zeile');
  const abstand = await seite.werte(`(() => {
    const zeile = document.querySelector('.kategorie-ausgaben button').getBoundingClientRect();
    const bereich = document.createRange();
    bereich.selectNodeContents(document.querySelector('.kategorie-ausgaben .betrag-spalte'));
    const text = bereich.getBoundingClientRect();
    return { oben: text.top - zeile.top, unten: zeile.bottom - text.bottom };
  })()`);
  assert.ok(Math.abs(abstand.oben - abstand.unten) <= 2, `oben ${abstand.oben}, unten ${abstand.unten}`);
  assert.deepEqual(seite.konsolenfehler, []);
});
