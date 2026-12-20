// @ts-check
/**
 * Rahmen der Oberfläche: Navigation über die Adresse (#…), damit die Zurück-Taste auf Android funktioniert.
 */
import { h } from './dom.js';
import { ausgabenAnsicht } from './ausgaben.js';
import { einstellungenAnsicht } from './einstellungen.js';
import { reiseNeuAnsicht } from './reise-neu.js';

/**
 * Was jede Ansicht zum Arbeiten bekommt.
 * @typedef {object} Kontext
 * @property {import('../kasse.js').Kasse} kasse
 * @property {(ziel: string) => void} gehe Wechselt zur Ansicht, z. B. `ausgaben`.
 * @property {() => void} neuZeichnen Zeichnet die aktuelle Ansicht mit dem neuen Stand.
 * @property {(text: string) => void} melde Zeigt eine kurze Bestätigung oben an.
 */

/** @typedef {(kontext: Kontext, parameter: string) => HTMLElement} Ansicht */

/** @type {Record<string, { ansicht: Ansicht, leiste: string | null }>} */
const ANSICHTEN = {
  ausgaben: { ansicht: ausgabenAnsicht, leiste: 'ausgaben' },
  einstellungen: { ansicht: einstellungenAnsicht, leiste: 'einstellungen' },
  'reise-neu': { ansicht: reiseNeuAnsicht, leiste: null },
};

const LEISTE = [
  { ziel: 'ausgaben', text: 'Ausgaben' },
  { ziel: 'einstellungen', text: 'Einstellungen' },
];

/**
 * Startet die Oberfläche im übergebenen Element.
 * @param {HTMLElement} wurzel
 * @param {import('../kasse.js').Kasse} kasse
 */
export function oberflaecheStarten(wurzel, kasse) {
  /** @type {string | null} */
  let meldung = kasse.hinweise.length > 0 ? kasse.hinweise.join(' ') : null;

  /** @type {Kontext} */
  const kontext = {
    kasse,
    gehe: (ziel) => {
      if (location.hash === `#${ziel}`) zeichnen();
      else location.hash = ziel;
    },
    neuZeichnen: () => zeichnen(),
    melde: (text) => {
      meldung = text;
    },
  };

  function zeichnen() {
    const [name = '', parameter = ''] = location.hash.replace(/^#/, '').split('/');
    const ohneReise = kasse.reisen().length === 0;
    const eintrag = ohneReise ? ANSICHTEN['reise-neu'] : (ANSICHTEN[name] ?? ANSICHTEN.ausgaben);
    if (!eintrag) return;
    const ansicht = eintrag.ansicht(kontext, decodeURIComponent(parameter));
    const teile = [];
    if (meldung) {
      teile.push(h('p', { class: 'hinweis meldung', role: 'status' }, meldung));
      meldung = null;
    }
    teile.push(ansicht);
    if (eintrag.leiste) teile.push(leiste(eintrag.leiste, kontext));
    wurzel.replaceChildren(...teile);
    window.scrollTo(0, 0);
  }

  window.addEventListener('hashchange', zeichnen);
  zeichnen();
}

/**
 * @param {string} aktiv
 * @param {Kontext} kontext
 */
function leiste(aktiv, kontext) {
  return h(
    'nav',
    { class: 'leiste', 'aria-label': 'Bereiche' },
    LEISTE.map(({ ziel, text }) =>
      h('button', { type: 'button', 'aria-current': ziel === aktiv ? 'page' : false, onclick: () => kontext.gehe(ziel) }, text),
    ),
  );
}
