// @ts-check
/**
 * Umschalter „Automatisch“, „Hell“, „Dunkel“ in den Einstellungen (4j). Angewendet wird die Wahl in `js/darstellung.js`.
 */
import { h } from './dom.js';

/** @typedef {'automatisch' | 'hell' | 'dunkel'} Darstellung */

/** @type {[Darstellung, string][]} */
const WAHL = [
  ['automatisch', 'Automatisch'],
  ['hell', 'Hell'],
  ['dunkel', 'Dunkel'],
];

/** @returns {Darstellung} */
function gespeichert() {
  const wert = localStorage.getItem('darstellung');
  return WAHL.find(([w]) => w === wert)?.[0] ?? 'automatisch';
}

/** @returns {HTMLElement} */
export function darstellungsBereich() {
  const jetzt = gespeichert();
  const chips = h(
    'div',
    { class: 'chips', id: 'darstellung', role: 'group', 'aria-label': 'Darstellung' },
    WAHL.map(([wert, text]) =>
      h(
        'button',
        {
          type: 'button',
          class: 'chip',
          'aria-pressed': String(wert === jetzt),
          onclick: (/** @type {MouseEvent} */ e) => {
            localStorage.setItem('darstellung', wert);
            document.dispatchEvent(new CustomEvent('darstellung', { detail: wert }));
            for (const chip of chips.children) chip.setAttribute('aria-pressed', String(chip === e.currentTarget));
          },
        },
        text,
      ),
    ),
  );
  return h('div', {}, chips, h('p', { class: 'leise' }, 'Automatisch folgt der Einstellung des Handys. Gilt nur auf diesem Gerät.'));
}
