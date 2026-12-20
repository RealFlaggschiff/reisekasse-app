// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { GeldFehler, kursAnzeigen, kursAusZahl, kursLesen, umrechnen } from '../../app/js/geld.js';

/** @param {RegExp} meldung */
const geldFehler = (meldung) => (/** @type {unknown} */ f) => f instanceof GeldFehler && meldung.test(f.message);

describe('umrechnen: Kurs = Einheiten der Fremdwährung je 1 Einheit Basiswährung', () => {
  const faelle = [
    // betrag, waehrung, kurs, basis, erwartet, warum
    [120000, 'THB', '36.608', 'EUR', 3278, '1.200 THB = 32,7797… €'],
    [15000, 'JPY', '161.23', 'EUR', 9303, 'Währung ohne Nachkommastellen'],
    [1000, 'EUR', '0.0062', 'JPY', 1613, 'Basis ohne Nachkommastellen: 10 € = 1.612,9 ¥'],
    [1234, 'KWD', '0.3305', 'EUR', 373, 'Währung mit 3 Nachkommastellen'],
    [373, 'EUR', '3.0265', 'KWD', 1232, 'Basis mit 3 Nachkommastellen'],
    [1, 'USD', '2', 'EUR', 1, 'genau ein halber Cent wird aufgerundet'],
    [3, 'USD', '2', 'EUR', 2, '1,5 Cent wird aufgerundet'],
    [5, 'USD', '4', 'EUR', 1, '1,25 Cent wird abgerundet'],
    [6320, 'EUR', '1', 'EUR', 6320, 'gleiche Währung bleibt gleich'],
    [999999999999, 'VND', '27000', 'EUR', 3703703704, 'sehr großer Betrag bleibt genau'],
    [99999999999999, 'EUR', '0.5', 'USD', 199999999999998, 'größter Betrag bleibt genau'],
    [1, 'VND', '27000', 'EUR', 0, 'winziger Betrag ergibt 0; das prüft die Kasse'],
  ];
  for (const [betrag, waehrung, kurs, basis, erwartet, warum] of faelle) {
    test(`${betrag} ${waehrung} zu ${kurs} in ${basis}: ${warum}`, () =>
      assert.equal(umrechnen(Number(betrag), String(waehrung), String(kurs), String(basis)), erwartet));
  }

  test('zu großes Ergebnis wird abgelehnt statt ungenau', () =>
    assert.throws(() => umrechnen(99999999999999, 'EUR', '0.0001', 'USD'), geldFehler(/zu groß/)));
  test('Kurs 0 wird abgelehnt', () => assert.throws(() => umrechnen(100, 'USD', '0', 'EUR'), geldFehler(/Kurs/)));
  test('kaputter Kurs wird abgelehnt', () => assert.throws(() => umrechnen(100, 'USD', '1,05', 'EUR'), geldFehler(/Kurs/)));
});

describe('kursLesen', () => {
  const gueltig = [
    ['36,608', '36.608'],
    ['36.608', '36.608'],
    ['1,0435', '1.0435'],
    [' 36,6 ', '36.6'],
    ['007,50', '7.5'],
    ['27000', '27000'],
    ['27.000,5', '27000.5'],
    ['1.234.567', '1234567'],
    ['0,0000001', '0.0000001'],
    ['2,', '2'],
    [',5', '0.5'],
  ];
  for (const [text, erwartet] of gueltig) {
    test(`„${text}“ ist ${erwartet}`, () => assert.equal(kursLesen(text), erwartet));
  }
  const ungueltig = [
    ['', /fehlt/],
    ['   ', /fehlt/],
    ['0', /größer als 0/],
    ['0,000', /größer als 0/],
    ['-1', /keine gültige Zahl/],
    ['1e5', /keine gültige Zahl/],
    ['abc', /keine gültige Zahl/],
    ['1,2,3', /keine gültige Zahl/],
    ['1.2.3,4', /keine gültige Zahl/],
    [',', /keine gültige Zahl/],
    ['1234567890,1234567', /zu viele Stellen/],
  ];
  for (const [text, meldung] of ungueltig) {
    test(`„${text}“ wird abgelehnt`, () => assert.throws(() => kursLesen(String(text)), geldFehler(/** @type {RegExp} */ (meldung))));
  }
});

describe('kursAusZahl: Zahl aus der Kurs-API als genauer Text', () => {
  const faelle = [
    [36.608, '36.608'],
    [1, '1'],
    [1.0, '1'],
    [0.027316, '0.027316'],
    [1e-7, '0.0000001'],
    [1.5e-8, '0.000000015'],
    [27123.5, '27123.5'],
  ];
  for (const [zahl, erwartet] of faelle) {
    test(`${zahl} ist „${erwartet}“`, () => assert.equal(kursAusZahl(Number(zahl)), erwartet));
  }
  for (const zahl of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 1e21]) {
    test(`${zahl} wird abgelehnt`, () => assert.throws(() => kursAusZahl(zahl), geldFehler(/Kurs/)));
  }
});

describe('kursAnzeigen', () => {
  const faelle = [
    ['36.608', '36,608'],
    ['27000', '27.000'],
    ['1.0435', '1,0435'],
    ['0.0000001', '0,0000001'],
    ['1', '1'],
  ];
  for (const [kurs, erwartet] of faelle) {
    test(`${kurs} wird „${erwartet}“`, () => assert.equal(kursAnzeigen(kurs), erwartet));
  }
});
