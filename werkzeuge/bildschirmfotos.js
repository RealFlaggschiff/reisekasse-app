// @ts-check
/**
 * Bildschirmfotos aller Ansichten in Handy-Größe mit erfundenen Beispieldaten, zum Ansehen der Gestaltung.
 * Aufruf: `node werkzeuge/bildschirmfotos.js [hell|dunkel]`. Die Bilder landen in `.testlauf/bilder`.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { starteEdge } from '../tests/oberflaeche/edge.js';
import { starteServer } from './server.js';

const ZIEL = resolve(fileURLToPath(new URL('../.testlauf/bilder', import.meta.url)));
const modus = process.argv[2] === 'dunkel' ? 'dark' : 'light';

/** Legt eine erfundene Reise mit Buchungen über die Kasse der App an. */
const BEISPIELDATEN = `(async () => {
  const { datenbankOeffnen } = await import('./js/datenbank.js');
  const { kasseLaden } = await import('./js/kasse.js');
  const umgebung = { jetzt: () => new Date(), neueId: () => crypto.randomUUID() };
  const kasse = await kasseLaden(await datenbankOeffnen(), umgebung);
  const reise = await kasse.reiseAnlegen({ name: 'Thailand 2027', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }, { name: 'Carla' }] });
  const [anna, ben, carla] = kasse.personenDerReise(reise);
  await kasse.ichBinSetzen(reise.id, anna.id);
  if (typeof kasse.buchungSpeichern === 'function') {
    const tag = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
    const buchungen = [
      { beschreibung: 'Hotel Chiang Mai', betrag: 18600, bezahltVon: anna.id, fuerPersonen: [anna.id, ben.id, carla.id], datum: tag(1) },
      { beschreibung: 'Abendessen am Nachtmarkt', betrag: 6320, bezahltVon: anna.id, fuerPersonen: [anna.id, ben.id, carla.id], datum: tag(0) },
      { beschreibung: 'Tuk-Tuk', betrag: 29000, waehrung: 'THB', kurs: '36.608', bezahltVon: ben.id, fuerPersonen: [ben.id, carla.id], datum: tag(0) },
    ];
    for (const b of buchungen) await kasse.buchungSpeichern({ art: 'ausgabe', reiseId: reise.id, ...b });
  }
  return true;
})()`;

await mkdir(ZIEL, { recursive: true });
const server = await starteServer();
const { seite, beenden } = await starteEdge();
try {
  await seite.sende('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: modus }] });
  // Erfundener Kurs statt Internet.
  await seite.kurseErsetzen((url) => ({
    status: 200,
    json: { date: /date=([\d-]+)/.exec(url)?.[1] ?? '', base: 'EUR', quote: 'THB', rate: 36.608 },
  }));
  await seite.oeffne(server.url);
  await seite.warteAufElement('h1');
  await seite.werte(BEISPIELDATEN);
  await seite.neuLaden();
  await seite.warteAufElement('#reise-titel');
  for (const ansicht of ['reisen', 'ausgaben', 'neu', 'saldo', 'einstellungen', 'reise-neu']) {
    await seite.werte(`location.hash = '${ansicht}'`);
    await seite.warte(`location.hash === '#${ansicht}'`);
    await seite.warteAufElement('#app > *');
    // Fenster so hoch wie die Seite, damit fest stehende Leisten unten bleiben.
    const hoehe = await seite.werte('Math.min(Math.max(document.documentElement.scrollHeight, 844), 2400)');
    await seite.sende('Emulation.setDeviceMetricsOverride', { width: 390, height: hoehe, deviceScaleFactor: 2, mobile: true });
    const { data } = await seite.sende('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: 390, height: hoehe, scale: 1 },
    });
    await seite.sende('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    const datei = join(ZIEL, `${ansicht}-${modus === 'dark' ? 'dunkel' : 'hell'}.png`);
    await writeFile(datei, Buffer.from(data, 'base64'));
    console.log(datei);
  }
} finally {
  await beenden();
  await server.schliessen();
}
