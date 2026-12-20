// @ts-check
/**
 * Typprüfung ohne installierte Pakete: nutzt das TypeScript, das in VS Code enthalten ist.
 * Prüft die App-Module nach `jsconfig.json` und den Service Worker mit den Typen für Worker.
 * Aufruf: `node werkzeuge/typpruefung.js`. Ohne Meldung und mit Code 0 ist alles in Ordnung.
 */
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJEKT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function typescriptFinden() {
  const orte = [process.env.REISEKASSE_TYPESCRIPT];
  for (const basis of [
    join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Microsoft VS Code'),
    'C:\\Program Files\\Microsoft VS Code',
  ]) {
    if (!existsSync(basis)) continue;
    orte.push(join(basis, 'resources', 'app', 'extensions', 'node_modules', 'typescript', 'lib', 'typescript.js'));
    for (const eintrag of readdirSync(basis)) {
      orte.push(join(basis, eintrag, 'resources', 'app', 'extensions', 'node_modules', 'typescript', 'lib', 'typescript.js'));
    }
  }
  const pfad = orte.find((o) => o && existsSync(o));
  if (!pfad) {
    console.error('TypeScript aus VS Code nicht gefunden. Pfad zu typescript.js über REISEKASSE_TYPESCRIPT angeben.');
    process.exit(2);
  }
  return createRequire(import.meta.url)(pfad);
}

const ts = typescriptFinden();
const konfig = ts.parseJsonConfigFileContent(
  ts.readConfigFile(join(PROJEKT, 'jsconfig.json'), ts.sys.readFile).config,
  ts.sys,
  PROJEKT,
);

const laeufe = [
  { dateien: konfig.fileNames, optionen: konfig.options },
  {
    dateien: [join(PROJEKT, 'app', 'sw.js')],
    optionen: { ...konfig.options, lib: ['lib.es2023.d.ts', 'lib.webworker.d.ts'] },
  },
];

let anzahl = 0;
for (const { dateien, optionen } of laeufe) {
  const programm = ts.createProgram(dateien, optionen);
  const meldungen = ts.getPreEmitDiagnostics(programm);
  anzahl += meldungen.length;
  if (meldungen.length > 0) {
    console.error(
      ts.formatDiagnosticsWithColorAndContext(meldungen, {
        getCanonicalFileName: (/** @type {string} */ f) => f,
        getCurrentDirectory: () => PROJEKT,
        getNewLine: () => '\n',
      }),
    );
  }
}
console.log(anzahl === 0 ? `Typprüfung ohne Meldung (TypeScript ${ts.version})` : `${anzahl} Meldungen der Typprüfung`);
process.exit(anzahl === 0 ? 0 : 1);
