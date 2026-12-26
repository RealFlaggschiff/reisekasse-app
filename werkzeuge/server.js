// @ts-check
/**
 * Kleiner Webserver für die Dateien aus `app`, nur für Entwicklung und Oberflächentests.
 * Er lauscht nur auf 127.0.0.1 und schickt nichts ins Netz.
 * Aufruf von Hand: `node werkzeuge/server.js [port]`, Standard 8080.
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Ordner, dessen Dateien ausgeliefert werden. */
export const APP_ORDNER = resolve(fileURLToPath(new URL('../app', import.meta.url)));

/** @type {Record<string, string>} */
const MEDIENTYPEN = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

/**
 * Gibt bei fehlender Datei `null` zurück und wirft alle anderen Fehler weiter.
 * @param {unknown} fehler
 * @returns {null}
 */
export function nurFehlendeDatei(fehler) {
  if (/** @type {NodeJS.ErrnoException} */ (fehler).code === 'ENOENT') return null;
  throw fehler;
}

/**
 * Startet den Server.
 * @param {number} port 0 heißt: freien Port wählen.
 * @param {string} unterpfad Pfad, unter dem die App liegt, z. B. `/reisekasse-app/` wie bei GitHub Pages.
 * @param {(pfad: string, text: string) => string} [aendern] Ändert Skripte beim Ausliefern; Tests stellen damit ein Hochladen nach.
 * @returns {Promise<{ url: string, schliessen: () => Promise<void> }>}
 */
export async function starteServer(port = 0, unterpfad = '/', aendern) {
  if (!/^\/([\w-]+\/)*$/.test(unterpfad)) throw new Error(`Ungültiger Unterpfad: ${unterpfad}`);
  const server = createServer(async (anfrage, antwort) => {
    try {
      const ganzerPfad = decodeURIComponent(new URL(anfrage.url ?? '/', 'http://localhost').pathname);
      if (!ganzerPfad.startsWith(unterpfad)) {
        antwort.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Nicht gefunden');
        return;
      }
      const pfad = ganzerPfad.slice(unterpfad.length - 1);
      let datei = normalize(join(APP_ORDNER, pfad));
      if (datei !== APP_ORDNER && !datei.startsWith(APP_ORDNER + sep)) {
        antwort.writeHead(403).end();
        return;
      }
      if ((await stat(datei).catch(nurFehlendeDatei))?.isDirectory()) {
        datei = join(datei, 'index.html');
      }
      const inhalt = await readFile(datei);
      const ausgabe = aendern && extname(datei) === '.js' ? aendern(pfad, inhalt.toString('utf8')) : inhalt;
      antwort.writeHead(200, {
        'Content-Type': MEDIENTYPEN[extname(datei)] ?? 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      antwort.end(ausgabe);
    } catch (fehler) {
      const code = /** @type {NodeJS.ErrnoException} */ (fehler).code;
      if (code === 'ENOENT' || code === 'EISDIR') {
        antwort.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Nicht gefunden');
      } else {
        console.error(fehler);
        antwort.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Serverfehler');
      }
    }
  });
  // Offene Verbindungen merken, damit `schliessen` sofort wirkt (wichtig für den Offline-Test).
  /** @type {Set<import('node:net').Socket>} */
  const verbindungen = new Set();
  server.on('connection', (s) => {
    verbindungen.add(s);
    s.on('close', () => verbindungen.delete(s));
  });
  await new Promise((fertig) => server.listen(port, '127.0.0.1', () => fertig(undefined)));
  const adresse = server.address();
  if (adresse === null || typeof adresse === 'string') throw new Error('Server hat keine Adresse.');
  return {
    url: `http://127.0.0.1:${adresse.port}${unterpfad}`,
    schliessen: () =>
      new Promise((fertig) => {
        for (const s of verbindungen) s.destroy();
        server.close(() => fertig());
      }),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await starteServer(Number(process.argv[2] ?? 8080));
  console.log(`Reisekasse läuft unter ${url} (Beenden mit Strg+C)`);
}
