// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { betragAlsEingabe, betragAnzeigen, betragLesen, GeldFehler, nachkommastellen } from '../../app/js/geld.js';

describe('nachkommastellen', () => {
  for (const [code, stellen] of /** @type {const} */ ([['EUR', 2], ['USD', 2], ['JPY', 0], ['KWD', 3], ['THB', 2], ['CLP', 0]])) {
    test(`${code} hat ${stellen}`, () => assert.equal(nachkommastellen(code), stellen));
  }
});

describe('betragLesen', () => {
  const gueltig = [
    ['12', 'EUR', 1200],
    ['12,5', 'EUR', 1250],
    ['12,50', 'EUR', 1250],
    ['0,01', 'EUR', 1],
    [',5', 'EUR', 50],
    ['12.50', 'EUR', 1250],
    ['1.234,56', 'EUR', 123456],
    ['1.234', 'EUR', 123400],
    ['1.234.567', 'EUR', 123456700],
    [' 63,20 ', 'EUR', 6320],
    ['1 234,56', 'EUR', 123456],
    ['1\u00a0234,56', 'EUR', 123456],
    ['1500', 'JPY', 1500],
    ['1.500', 'JPY', 1500],
    ['1,234', 'KWD', 1234],
    ['1.234', 'KWD', 1234],
    ['0', 'EUR', 0],
    ['999999999999,99', 'EUR', 99999999999999],
  ];
  for (const [text, code, erwartet] of gueltig) {
    test(`„${text}“ in ${code} ist ${erwartet}`, () => assert.equal(betragLesen(String(text), String(code)), erwartet));
  }

  const ungueltig = [
    ['', 'EUR', /fehlt/],
    ['   ', 'EUR', /fehlt/],
    ['abc', 'EUR', /Zahl/],
    ['12€', 'EUR', /Zahl/],
    ['-5', 'EUR', /Zahl/],
    ['1,234', 'EUR', /Nachkommastellen/],
    ['1,5', 'JPY', /Nachkommastellen/],
    ['1,2,3', 'EUR', /Zahl/],
    ['1.23.4', 'EUR', /Zahl/],
    ['1e5', 'EUR', /Zahl/],
    ['1000000000000', 'EUR', /groß/],
  ];
  for (const [text, code, meldung] of ungueltig) {
    test(`„${text}“ in ${code} wird abgelehnt`, () => {
      assert.throws(() => betragLesen(String(text), String(code)), (f) => f instanceof GeldFehler && /** @type {RegExp} */ (meldung).test(f.message));
    });
  }
});

describe('betragAnzeigen', () => {
  const faelle = [
    [6320, 'EUR', '63,20 €'],
    [123456, 'EUR', '1.234,56 €'],
    [-1000, 'EUR', '-10,00 €'],
    [1, 'EUR', '0,01 €'],
    [0, 'EUR', '0,00 €'],
    [1500, 'JPY', '1.500 ¥'],
    [9_007_199_254_740_991, 'EUR', '90.071.992.547.409,91 €'],
  ];
  for (const [betrag, code, erwartet] of faelle) {
    test(`${betrag} ${code}`, () => assert.equal(betragAnzeigen(Number(betrag), String(code)).replace(/\u00a0/g, ' '), erwartet));
  }
});

describe('betragAlsEingabe', () => {
  test('ohne Tausenderpunkte und Währungszeichen, wieder lesbar', () => {
    for (const [betrag, code] of /** @type {const} */ ([[6320, 'EUR'], [123456, 'EUR'], [5, 'EUR'], [1500, 'JPY'], [1234, 'KWD']])) {
      const text = betragAlsEingabe(betrag, code);
      assert.doesNotMatch(text, /[.€¥ ]/);
      assert.equal(betragLesen(text, code), betrag);
    }
    assert.equal(betragAlsEingabe(6320, 'EUR'), '63,20');
  });
});
