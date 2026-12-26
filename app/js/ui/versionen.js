// @ts-check
/**
 * Ansicht „Was ist neu?“ (10f, Variante A): ob es eine neue Version gibt und alle Versionen mit ihren Änderungen.
 * Die letzte Zeile der Einstellungen führt hierher.
 */
import { tagKurz } from '../datum.js';
import { VERSION } from '../version.js';
import { VERSIONEN } from '../versionen.js';
import { abgleichSymbol } from './abgleich-symbol.js';
import { h } from './dom.js';
import { kopfleiste } from './kopf.js';
import { updateKarte } from './version.js';

/**
 * @param {import('./app.js').Kontext} kontext
 * @returns {import('./app.js').Seite}
 */
export function versionenAnsicht(kontext) {
  return {
    kopf: kopfleiste({
      titel: 'Was ist neu?',
      zurueck: { text: 'Zurück zu den Einstellungen', tun: () => kontext.gehe('app-einstellungen', { ersetzen: true }) },
      symbol: abgleichSymbol(kontext),
    }),
    inhalt: h('div', { class: 'inhalt' }, 'serviceWorker' in navigator ? updateKarte(navigator.serviceWorker) : null, ...VERSIONEN.map(karte)),
  };
}

/** @param {import('../versionen.js').Versionseintrag} eintrag */
function karte({ version, vom, neu }) {
  return h(
    'section',
    { class: 'karte version-karte' },
    h(
      'div',
      { class: 'version-kopf' },
      h('h2', {}, `Version ${version}`),
      version === VERSION ? h('span', { class: 'schild ausgeglichen' }, 'installiert') : null,
      h('span', { class: 'leise version-tag' }, tagKurz(vom)),
    ),
    h('ul', {}, ...neu.map((punkt) => h('li', {}, punkt))),
  );
}
