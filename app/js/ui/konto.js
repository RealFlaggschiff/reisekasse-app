// @ts-check
/**
 * Abschnitt „Gemeinsames Konto“ in den Einstellungen der Reise (9b): erst die Inhaber wählen, danach nur noch „Ein“ und „Aus“.
 */
import { KONTO_NAME } from '../kasse.js';
import { aufzaehlung } from './bausteine.js';
import { h } from './dom.js';

/**
 * @param {import('./app.js').Kontext} kontext
 * @param {import('../eintraege.js').Reise} reise
 * @param {(aktion: () => Promise<void>) => Promise<void>} aendern Führt eine Änderung aus und zeichnet die Seite neu.
 * @returns {HTMLElement | null} `null`, solange nur eine Person mitreist.
 */
export function kontoBereich(kontext, reise, aendern) {
  const { kasse } = kontext;
  const personen = kasse.personenDerReise(reise);
  if (personen.length < 2) return null;
  const konto = kasse.konto(reise.id);
  const namen = (/** @type {readonly string[]} */ ids) => aufzaehlung(personen.filter((p) => ids.includes(p.id)).map((p) => p.name));
  const inhalt = h('div', {});

  /** @param {string} text @param {boolean} an @param {() => void} beiTipp */
  const chip = (text, an, beiTipp) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(an), onclick: beiTipp }, text);

  /** @param {readonly string[]} inhaber */
  function inhaberWaehlen(inhaber) {
    const umschalten = (/** @type {string} */ id) => inhaberWaehlen(inhaber.includes(id) ? inhaber.filter((i) => i !== id) : [...inhaber, id]);
    inhalt.replaceChildren(
      h('p', { class: 'leise' }, 'Wem gehört es? Mindestens zwei antippen.'),
      h(
        'div',
        { class: 'chips', id: 'konto-inhaber', role: 'group', 'aria-label': 'Wem gehört das gemeinsame Konto?' },
        personen.map((p) => chip(p.name, inhaber.includes(p.id), () => umschalten(p.id))),
      ),
      h('p', { class: 'leise', id: 'konto-hinweis' }, inhaber.length < 2 ? '' : `Zahlungen davon zählen für ${namen(inhaber)} zu gleichen Teilen.`),
      h(
        'button',
        {
          type: 'button',
          id: 'konto-einschalten',
          disabled: inhaber.length < 2,
          onclick: () => void aendern(() => kasse.kontoSetzen(reise.id, { inhaber: [...inhaber], ein: true })),
        },
        konto?.ein ? 'Übernehmen' : 'Einschalten',
      ),
    );
  }

  if (!konto) {
    inhaberWaehlen([]);
  } else {
    const schalten = (/** @type {boolean} */ ein) => void aendern(() => kasse.kontoSetzen(reise.id, { inhaber: konto.inhaber, ein }));
    inhalt.append(
      h(
        'div',
        { class: 'kopf' },
        h('span', { id: 'konto-wem' }, `Gehört ${namen(konto.inhaber)}`),
        h('button', { type: 'button', class: 'link', id: 'konto-aendern', 'aria-label': 'Inhaber ändern', onclick: () => inhaberWaehlen(konto.inhaber) }, 'Ändern'),
      ),
      h(
        'div',
        { class: 'chips', id: 'konto-ein', role: 'group', 'aria-label': KONTO_NAME },
        chip('Ein', konto.ein, () => schalten(true)),
        chip('Aus', !konto.ein, () => schalten(false)),
      ),
      h('p', { class: 'leise' }, konto.ein ? 'Steht beim Erfassen unter „Bezahlt von“ und beim Ausgleich zur Wahl.' : 'Beim Erfassen und beim Ausgleich taucht es nicht auf.'),
    );
  }
  return h('div', { id: 'konto' }, h('h2', {}, KONTO_NAME), inhalt);
}
