// @ts-check
/**
 * Firmenrechner: legt `reisekasse.bundle` und die Batch-Datei zum Hochladen neben den Projektordner,
 * zum Mitnehmen auf den privaten Rechner (ANLEITUNG-Hochladen.md). Lädt selbst nichts hoch.
 * Aufruf: `npm run bundle`.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tagKurz } from '../app/js/datum.js';
import { VERSION, VERSION_VOM } from '../app/js/version.js';

const PROJEKT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const ZIEL = resolve(PROJEKT, '..');

/** @param {string[]} argumente */
const git = (argumente) => execFileSync('git', argumente, { cwd: PROJEKT, encoding: 'utf8' }).trim();

if (git(['branch', '--show-current']) !== 'main') {
  console.error('Abgebrochen: Bitte erst auf den Zweig main wechseln.');
  process.exit(1);
}
const offen = git(['status', '--porcelain', '--untracked-files=no']);
if (offen) {
  console.error(`Abgebrochen: Es gibt noch nicht committete Änderungen, sie kämen nicht mit:\n${offen}`);
  process.exit(1);
}
// Nicht erfasste Dateien kommen nie mit; das ist für eigene Testdaten gewollt, aber eine vergessene neue Datei soll auffallen.
const fremd = git(['status', '--porcelain']);
if (fremd) console.warn(`Hinweis: Diese Dateien sind nicht in Git und kommen nicht mit:\n${fremd}`);
const bundle = join(ZIEL, 'reisekasse.bundle');
git(['bundle', 'create', bundle, 'main']);
const batch = join(ZIEL, 'reisekasse-hochladen.bat');
copyFileSync(join(PROJEKT, 'werkzeuge', 'reisekasse-hochladen.bat'), batch);
console.log(`Bereit zum Mitnehmen:\n  ${bundle}\n  ${batch}\nVersion ${VERSION} vom ${tagKurz(VERSION_VOM)}\nStand: ${git(['log', '-1', '--format=%h %s'])}`);
