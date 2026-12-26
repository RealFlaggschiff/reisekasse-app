// @ts-check
/**
 * Ansicht „Einstellungen“ der App: was für alle Reisen gilt. Was nur eine Reise betrifft, steht in `einstellungen.js`.
 */
import { abgleichBereich } from './abgleich.js';
import { abgleichSymbol } from './abgleich-symbol.js';
import { altimportBereich } from './altimport.js';
import { darstellungsBereich } from './darstellung.js';
import { h } from './dom.js';
import { kopfleiste } from './kopf.js';
import { sicherungsBereich } from './sicherung.js';
import { versionsZeile } from './version.js';

/**
 * @param {import('./app.js').Kontext} kontext
 * @returns {import('./app.js').Seite}
 */
export function appEinstellungenAnsicht(kontext) {
  return {
    kopf: kopfleiste({ titel: 'Einstellungen', symbol: abgleichSymbol(kontext) }),
    inhalt: h(
      'div',
      { class: 'inhalt' },
      h('h2', {}, 'Abgleich'),
      abgleichBereich(kontext),

      h('h2', {}, 'Darstellung'),
      darstellungsBereich(),

      h('h2', {}, 'Sicherung'),
      sicherungsBereich(kontext, { speichern: true }),
      altimportBereich(kontext),
      versionsZeile(kontext),
    ),
  };
}
