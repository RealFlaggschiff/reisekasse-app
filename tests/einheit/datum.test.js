// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heute, istKalendertag, tagAnzeigen, zeitpunktAnzeigen, zeitraumAnzeigen } from '../../app/js/datum.js';

test('heute nimmt den Kalendertag der Ortszeit, auch kurz vor Mitternacht', () => {
  assert.equal(heute(new Date(2026, 11, 20, 23, 59, 59)), '2026-12-20');
  assert.equal(heute(new Date(2026, 0, 1, 0, 0, 0)), '2026-01-01');
});

test('Kalendertage prüfen, auch Schaltjahr und Monatsende', () => {
  for (const tag of ['2026-12-20', '2028-02-29', '2026-01-31']) assert.ok(istKalendertag(tag), tag);
  for (const tag of ['2026-02-29', '2026-04-31', '2026-13-01', '2026-12-1', '20.12.2026', '', '2026-00-10']) {
    assert.ok(!istKalendertag(tag), tag);
  }
});

test('Tage werden kurz und deutsch angezeigt', () => {
  const h = '2026-12-20';
  assert.equal(tagAnzeigen('2026-12-20', h), 'Heute');
  assert.equal(tagAnzeigen('2026-12-19', h), 'Gestern');
  assert.equal(tagAnzeigen('2026-12-18', h), 'Fr., 18. Dez.');
  assert.equal(tagAnzeigen('2025-12-31', h), 'Mi., 31. Dez. 2025');
  assert.equal(tagAnzeigen('2027-01-01', '2026-12-31'), 'Fr., 1. Jan. 2027');
  assert.equal(tagAnzeigen('2026-01-01', '2026-01-01'), 'Heute');
  assert.equal(tagAnzeigen('2025-12-31', '2026-01-01'), 'Gestern');
});

test('Zeitraum kurz und ohne doppelte Angaben', () => {
  const faelle = [
    ['2026-12-20', '2026-12-20', '20.12.2026'],
    ['2026-12-18', '2026-12-22', '18.–22.12.2026'],
    ['2026-11-28', '2026-12-03', '28.11.–03.12.2026'],
    ['2026-12-28', '2027-01-03', '28.12.2026–03.01.2027'],
  ];
  for (const [von, bis, erwartet] of faelle) assert.equal(zeitraumAnzeigen(von ?? '', bis ?? ''), erwartet, `${von} bis ${bis}`);
});

test('Zeitpunkt in Ortszeit: heute, gestern oder mit Tag', () => {
  const jetzt = new Date(2026, 11, 20, 15, 0);
  /** @param {[number, number, number, number, number]} z */
  const zeigt = (...z) => zeitpunktAnzeigen(new Date(...z).toISOString(), jetzt);
  assert.equal(zeigt(2026, 11, 20, 0, 5), 'heute, 00:05');
  assert.equal(zeigt(2026, 11, 19, 23, 59), 'gestern, 23:59');
  assert.equal(zeigt(2026, 11, 14, 9, 12), 'Mo., 14. Dez., 09:12');
});
