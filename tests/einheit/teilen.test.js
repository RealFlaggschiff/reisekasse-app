// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mailAdresse } from '../../app/js/ui/teilen.js';

test('Mailadresse: Umlaute, Emoji, Umbrüche und Sonderzeichen kommen unverändert an', () => {
  const adresse = mailAdresse('Käse & Wein', 'Zeile 1 🍕\nZeile 2?');
  assert.equal(adresse, `mailto:?subject=${encodeURIComponent('Käse & Wein')}&body=${encodeURIComponent('Zeile 1 🍕\r\nZeile 2?')}`);
});

test('ein zerschnittenes Emoji wird ersetzt, statt die Seite abbrechen zu lassen', () => {
  assert.equal(mailAdresse('Rom \ud83c', '\udf55 Eis 🍕'), `mailto:?subject=${encodeURIComponent('Rom \ufffd')}&body=${encodeURIComponent('\ufffd Eis 🍕')}`);
});
