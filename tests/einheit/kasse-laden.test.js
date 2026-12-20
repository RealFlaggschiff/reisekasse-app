// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kasseLaden } from '../../app/js/kasse.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

test('erster Start legt eine Gerätekennung an und speichert sie', async () => {
  const db = speicherImArbeitsspeicher();
  const kasse = await kasseLaden(db, testUmgebung());
  assert.equal(kasse.einstellungen.geraetId, 'id-001');
  const zweiter = await kasseLaden(db, testUmgebung());
  assert.equal(zweiter.einstellungen.geraetId, 'id-001');
});

test('leere Kasse hat keine Reise', async () => {
  const kasse = await kasseLaden(speicherImArbeitsspeicher(), testUmgebung());
  assert.deepEqual(kasse.reisen(), []);
  assert.equal(kasse.aktiveReise(), undefined);
  assert.deepEqual(kasse.hinweise, []);
});

test('kaputte gespeicherte Einträge werden übersprungen und gemeldet', async () => {
  const db = speicherImArbeitsspeicher();
  db.daten.personen.set('p1', {
    id: 'p1', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', deviceId: 'g', deleted: false, name: 'Anna',
  });
  db.daten.personen.set('kaputt', { id: 'kaputt', name: 42 });
  db.daten.reisen.set('r-kaputt', { id: 'r-kaputt', name: 'Ohne Rest' });
  db.daten.buchungen.set('b-kaputt', { id: 'b-kaputt', betragBasis: 1.5 });
  const kasse = await kasseLaden(db, testUmgebung());
  assert.deepEqual([...kasse.personen.keys()], ['p1']);
  assert.deepEqual(kasse.reisen(), []);
  assert.equal(kasse.hinweise.length, 3);
  assert.match(kasse.hinweise[0] ?? '', /übersprungen/);
});
