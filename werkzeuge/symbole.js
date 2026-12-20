// @ts-check
/**
 * Erzeugt die PNG-Symbole der App aus `app/bilder/symbol.svg` mit dem unsichtbaren Edge.
 * Nur nötig, wenn sich das Symbol ändert: `node werkzeuge/symbole.js`.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { starteEdge } from '../tests/oberflaeche/edge.js';
import { APP_ORDNER } from './server.js';

const GROESSEN = [
  { datei: 'symbol-192.png', px: 192 },
  { datei: 'symbol-512.png', px: 512 },
  { datei: 'apple-touch-icon.png', px: 180 },
];

const svg = await readFile(join(APP_ORDNER, 'bilder', 'symbol.svg'), 'utf8');
const { seite, beenden } = await starteEdge();
try {
  for (const { datei, px } of GROESSEN) {
    await seite.sende('Emulation.setDeviceMetricsOverride', { width: px, height: px, deviceScaleFactor: 1, mobile: false });
    const html = `<html><body style="margin:0">${svg.replace('<svg ', `<svg width="${px}" height="${px}" `)}</body></html>`;
    await seite.oeffne('data:text/html;base64,' + Buffer.from(html).toString('base64'));
    const { data } = await seite.sende('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: px, height: px, scale: 1 } });
    await writeFile(join(APP_ORDNER, 'bilder', datei), Buffer.from(data, 'base64'));
    console.log(`${datei} (${px} px) geschrieben`);
  }
} finally {
  await beenden();
}
