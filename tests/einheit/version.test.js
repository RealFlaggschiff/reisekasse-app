// @ts-check
/** Versionsnummer X.Y.Z: dieselbe in der App, im Service Worker und beim Bundle (R15). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { istKalendertag } from '../../app/js/datum.js';
import { VERSION, VERSION_VOM } from '../../app/js/version.js';
import { APP_ORDNER } from '../../werkzeuge/server.js';

test('Die Version hat die Form X.Y.Z ohne führende Nullen und einen echten Tag', () => {
  assert.match(VERSION, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  assert.ok(istKalendertag(VERSION_VOM));
});

test('Der Service Worker trägt dieselbe Version wie die App, sonst meldet die App ständig eine neue', async () => {
  const quelltext = await readFile(join(APP_ORDNER, 'sw.js'), 'utf8');
  assert.equal(/^const VERSION = '([^']+)';$/m.exec(quelltext)?.[1], VERSION);
});

test('Die Batch-Datei zum Hochladen findet die Version in genau einer Zeile', async () => {
  const batch = await readFile(new URL('../../werkzeuge/reisekasse-hochladen.bat', import.meta.url), 'utf8');
  const gesucht = /findstr \/b \/c:"([^"]+)" app\\js\\version\.js/.exec(batch)?.[1];
  assert.ok(gesucht, 'Suche nach der Version nicht gefunden');
  const zeilen = (await readFile(join(APP_ORDNER, 'js/version.js'), 'utf8')).split(/\r?\n/).filter((z) => z.startsWith(gesucht));
  assert.equal(zeilen.length, 1);
  assert.equal(zeilen[0]?.split("'")[1], VERSION);
});
