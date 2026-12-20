// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { APP_ORDNER } from '../../werkzeuge/server.js';

/** @param {string} ordner @returns {Promise<string[]>} */
async function alleDateien(ordner) {
  const eintraege = await readdir(ordner, { withFileTypes: true, recursive: true });
  return eintraege
    .filter((e) => e.isFile())
    .map((e) => relative(APP_ORDNER, join(e.parentPath, e.name)).split(sep).join('/'));
}

test('Service Worker hält genau die Dateien der App vor', async () => {
  const quelltext = await readFile(join(APP_ORDNER, 'sw.js'), 'utf8');
  const block = /const DATEIEN = \[([\s\S]*?)\];/.exec(quelltext);
  assert.ok(block, 'Liste DATEIEN nicht gefunden');
  const liste = [...(block[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);

  assert.ok(liste.includes('./'), 'Startadresse fehlt');
  assert.equal(new Set(liste).size, liste.length, 'Datei doppelt in der Liste');
  const erwartet = (await alleDateien(APP_ORDNER)).filter((d) => d !== 'sw.js').sort();
  assert.deepEqual(liste.filter((d) => d !== './').sort(), erwartet);
});
