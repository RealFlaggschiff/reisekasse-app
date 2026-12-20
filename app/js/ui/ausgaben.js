// @ts-check
/**
 * Ansicht „Ausgaben“ (Startbildschirm): Reise, Kennzahlen und Liste der Ausgaben nach Tagen.
 */
import { ausfuehren } from './bausteine.js';
import { h } from './dom.js';

/**
 * @param {import('./app.js').Kontext} kontext
 * @returns {HTMLElement}
 */
export function ausgabenAnsicht(kontext) {
  const { kasse } = kontext;
  const reise = kasse.aktiveReise();
  if (!reise) return h('div');
  return h(
    'div',
    { class: 'inhalt' },
    reiseKopf(kontext, reise),
    h('p', { class: 'leise leer' }, 'Noch keine Ausgaben.'),
  );
}

/**
 * Kopf mit dem Namen der Reise; bei mehreren Reisen als Auswahl zum Wechseln.
 * @param {import('./app.js').Kontext} kontext
 * @param {import('../eintraege.js').Reise} reise
 */
export function reiseKopf(kontext, reise) {
  const reisen = kontext.kasse.reisen();
  if (reisen.length < 2) return h('h1', { id: 'reise-titel' }, reise.name);
  const fehler = h('p', { class: 'fehler', role: 'alert' });
  return h(
    'div',
    { class: 'kopf' },
    h(
      'select',
      {
        id: 'reise-wahl',
        'aria-label': 'Reise wählen',
        onchange: (/** @type {Event} */ e) =>
          ausfuehren(fehler, async () => {
            await kontext.kasse.reiseWaehlen(/** @type {HTMLSelectElement} */ (e.target).value);
            kontext.neuZeichnen();
          }),
      },
      reisen.map((r) => h('option', { value: r.id, selected: r.id === reise.id }, r.name)),
    ),
    fehler,
  );
}
