// @ts-check
/**
 * Fester Kopf jeder Seite (10c, Variante B): Pfeil zurück, daneben der Name der Reise oder der Titel, rechts das Symbol zum
 * Abgleichen. In einer Reise steht die Überschrift der Seite darunter im Inhalt.
 */
import { abgleichSymbol } from './abgleich-symbol.js';
import { h } from './dom.js';

/** @typedef {{ text: string, tun: () => void }} Zurueck `text` sagt für Vorleseprogramme, wohin der Pfeil führt. */

/**
 * @param {object} teile
 * @param {string | HTMLElement} teile.titel Ein Text wird die Überschrift der Seite.
 * @param {Zurueck} [teile.zurueck] Ohne gibt es keinen Pfeil.
 * @param {HTMLElement} [teile.knopf] Eigener Knopf der Seite, rechts vor dem Symbol.
 * @param {ReturnType<typeof abgleichSymbol>} [teile.symbol]
 * @returns {HTMLElement}
 */
export function kopfleiste({ titel, zurueck, knopf, symbol = null }) {
  return h(
    'header',
    { class: 'kopfleiste' },
    h(
      'div',
      { class: 'kopfzeile' },
      zurueck ? h('button', { type: 'button', class: 'link', id: 'zurueck', 'aria-label': zurueck.text, onclick: zurueck.tun }, '‹') : null,
      typeof titel === 'string' ? h('h1', {}, titel) : titel,
      knopf,
      symbol?.knopf,
    ),
    symbol?.text,
  );
}

/**
 * Kopf einer Seite, die zu einer Reise gehört.
 * @param {import('./app.js').Kontext} kontext
 * @param {import('../eintraege.js').Reise} reise
 * @param {{ ziel: string, text: string }} [zurueck]
 */
export function reiseKopf(kontext, reise, zurueck = { ziel: 'reisen', text: 'Zurück zu den Reisen' }) {
  return kopfleiste({
    titel: reiseTitel(reise),
    zurueck: { text: zurueck.text, tun: () => kontext.gehe(zurueck.ziel) },
    symbol: abgleichSymbol(kontext),
  });
}

/**
 * Kopf eines Formulars in einer Reise: Der Pfeil bricht ab und führt dorthin, woher man kam.
 * @param {import('../eintraege.js').Reise} reise
 */
export function reiseFormularKopf(reise) {
  return kopfleiste({ titel: reiseTitel(reise), zurueck: zurueckImVerlauf() });
}

/** @returns {Zurueck} */
export const zurueckImVerlauf = () => ({ text: 'Zurück', tun: () => history.back() });

/** @param {import('../eintraege.js').Reise} reise */
const reiseTitel = (reise) => h('span', { id: 'reise-titel' }, reise.name);
