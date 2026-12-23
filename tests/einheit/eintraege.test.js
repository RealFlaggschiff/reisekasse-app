// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geaendert, geloescht, istBuchung, istReise, neuerEintrag } from '../../app/js/eintraege.js';
import { testUmgebung } from './hilfen.js';

const GERAET = 'geraet-a';

test('neuer Eintrag bekommt ID, Zeiten, Gerät und keine Löschmarkierung', () => {
  const umgebung = testUmgebung();
  const person = neuerEintrag({ name: 'Anna' }, umgebung, GERAET);
  assert.deepEqual(person, {
    id: 'id-001',
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z',
    deviceId: GERAET,
    deleted: false,
    name: 'Anna',
  });
});

test('Änderung behält ID und Anlagezeit, setzt Änderungszeit und Gerät neu, ohne das Original zu verändern', () => {
  const umgebung = testUmgebung();
  const original = neuerEintrag({ name: 'Anna' }, umgebung, GERAET);
  umgebung.weiter(60_000);
  const neu = geaendert(original, { name: 'Anne' }, umgebung, 'geraet-b');
  assert.equal(neu.id, original.id);
  assert.equal(neu.createdAt, '2026-12-20T10:00:00.000Z');
  assert.equal(neu.updatedAt, '2026-12-20T10:01:00.000Z');
  assert.equal(neu.deviceId, 'geraet-b');
  assert.equal(neu.name, 'Anne');
  assert.equal(original.name, 'Anna');
  assert.equal(original.updatedAt, '2026-12-20T10:00:00.000Z');
});

test('Löschen setzt nur die Löschmarkierung', () => {
  const umgebung = testUmgebung();
  const original = neuerEintrag({ name: 'Anna' }, umgebung, GERAET);
  umgebung.weiter(1000);
  const weg = geloescht(original, umgebung, GERAET);
  assert.equal(weg.deleted, true);
  assert.equal(weg.name, 'Anna');
  assert.equal(weg.updatedAt, '2026-12-20T10:00:01.000Z');
  assert.equal(original.deleted, false);
});

test('Änderung darf Kopffelder nicht überschreiben', () => {
  const umgebung = testUmgebung();
  const original = neuerEintrag({ name: 'Anna' }, umgebung, GERAET);
  const neu = geaendert(original, /** @type {any} */ ({ id: 'fremd', createdAt: '1999-01-01T00:00:00.000Z' }), umgebung, GERAET);
  assert.equal(neu.id, original.id);
  assert.equal(neu.createdAt, original.createdAt);
});

test('Buchung: Uhrzeit darf fehlen (ältere Einträge) oder leer sein, sonst SS:MM', () => {
  const umgebung = testUmgebung();
  const buchung = neuerEintrag(
    { reiseId: 'r', art: 'ausgabe', datum: '2026-12-20', beschreibung: '', betrag: 100, waehrung: 'EUR', kurs: '1', betragBasis: 100, bezahltVon: 'a', fuerPersonen: ['a'] },
    umgebung,
    GERAET,
  );
  assert.ok(istBuchung(buchung), 'ohne Uhrzeit');
  for (const zeit of ['', '00:00', '23:59']) assert.ok(istBuchung({ ...buchung, zeit }), zeit);
  for (const zeit of ['24:00', '9:00', 900, null]) assert.ok(!istBuchung({ ...buchung, zeit }), String(zeit));
});

test('Buchung: Kategorie darf fehlen (ältere Einträge); eine unbekannte Kennung späterer Fassungen bleibt gültig', () => {
  const buchung = neuerEintrag(
    { reiseId: 'r', art: 'ausgabe', datum: '2026-12-20', beschreibung: '', betrag: 100, waehrung: 'EUR', kurs: '1', betragBasis: 100, bezahltVon: 'a', fuerPersonen: ['a'] },
    testUmgebung(),
    GERAET,
  );
  assert.ok(istBuchung(buchung), 'ohne Kategorie');
  assert.ok(istBuchung({ ...buchung, kategorie: 'essen', kategorieVonHand: true }));
  assert.ok(istBuchung({ ...buchung, kategorie: 'tauchen', kategorieVonHand: false }), 'unbekannte Kennung');
  for (const kategorie of ['', 'Essen', 'es sen', '<b>', 7, null]) {
    assert.ok(!istBuchung({ ...buchung, kategorie, kategorieVonHand: false }), String(kategorie));
  }
  for (const kategorieVonHand of ['ja', 1, null]) {
    assert.ok(!istBuchung({ ...buchung, kategorie: 'essen', kategorieVonHand }), String(kategorieVonHand));
  }
});

test('Reise: Währungsliste darf fehlen (ältere Reisen), sonst Codes mit leerem oder gültigem Kurs', () => {
  const reise = neuerEintrag({ name: 'Rom', basiswaehrung: 'EUR', personenIds: ['a'] }, testUmgebung(), GERAET);
  assert.ok(istReise(reise));
  assert.ok(istReise({ ...reise, waehrungen: [] }));
  assert.ok(istReise({ ...reise, waehrungen: [{ code: 'USD', kurs: '' }, { code: 'THB', kurs: '36.608' }] }));
  assert.ok(istReise({ ...reise, entfernt: ['p1', 'THB'] }));
  for (const entfernt of ['p1', [1], {}]) assert.ok(!istReise({ ...reise, entfernt }), JSON.stringify(entfernt));
  for (const waehrungen of [[{ code: 'usd', kurs: '' }], [{ code: 'USD', kurs: '1,2' }], [{ code: 'USD' }], ['USD'], {}]) {
    assert.ok(!istReise({ ...reise, waehrungen }), JSON.stringify(waehrungen));
  }
});
