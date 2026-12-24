// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { runInNewContext } from 'node:vm';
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

test('Eine neue Fassung löscht nur eigene alte Zwischenspeicher, nicht die anderer Apps unter derselben Adresse', async () => {
  const quelltext = await readFile(join(APP_ORDNER, 'sw.js'), 'utf8');
  const nummer = /const VERSION = `\$\{VORSILBE\}(\d+)`/.exec(quelltext)?.[1];
  assert.ok(nummer, 'VERSION nicht gefunden');
  const namen = ['reisekasse-1', `reisekasse-${nummer}`, 'seite-abc', 'wochen'];
  /** @typedef {(ereignis: { waitUntil: (p: Promise<unknown>) => void }) => void} Hoerer */
  /** @type {Map<string, Hoerer>} */
  const hoerer = new Map();
  /** @type {string[]} */
  const geloescht = [];
  runInNewContext(quelltext, {
    self: {
      addEventListener: (/** @type {string} */ name, /** @type {Hoerer} */ f) => hoerer.set(name, f),
      clients: { claim: async () => {} },
    },
    caches: { keys: async () => namen, delete: async (/** @type {string} */ name) => geloescht.push(name) },
  });

  /** @type {Promise<unknown> | undefined} */
  let fertig;
  hoerer.get('activate')?.({ waitUntil: (p) => { fertig = p; } });
  await fertig;
  assert.deepEqual(geloescht, ['reisekasse-1']);
});
