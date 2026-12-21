// @ts-check
/**
 * Rahmen der Oberfläche: Navigation über die Adresse (#…), damit die Zurück-Taste auf Android funktioniert.
 */
import { h } from './dom.js';
import { ausgabenAnsicht } from './ausgaben.js';
import { auswertungAnsicht } from './auswertung.js';
import { einstellungenAnsicht } from './einstellungen.js';
import { erfassenAnsicht } from './erfassen.js';
import { saldoAnsicht } from './saldo.js';
import { reiseNeuAnsicht } from './reise-neu.js';
import { reisenAnsicht } from './reisen.js';
import { personAnsicht } from './person.js';

/**
 * Was jede Ansicht zum Arbeiten bekommt.
 * @typedef {object} Kontext
 * @property {import('../kasse.js').Kasse} kasse
 * @property {import('../kurse.js').Kursdienst} kurse
 * @property {() => Date} jetzt Uhr; Tests können sie ersetzen.
 * @property {(ziel: string, optionen?: { ersetzen?: boolean }) => void} gehe Wechselt zur Ansicht, z. B. `ausgaben`.
 *   Mit `ersetzen` ersetzt sie den Eintrag im Verlauf, damit „Zurück“ nicht in ein gespeichertes Formular führt.
 * @property {() => void} neuZeichnen Zeichnet die aktuelle Ansicht mit dem neuen Stand.
 * @property {(text: string) => void} melde Zeigt eine kurze Bestätigung oben an.
 */

/**
 * Eine Ansicht liefert ihren Inhalt, auf Wunsch mit einem Knopf über der unteren Leiste.
 * @typedef {(kontext: Kontext, parameter: string) => HTMLElement | { inhalt: HTMLElement, fuss: HTMLElement }} Ansicht
 */

/** @type {Record<string, { ansicht: Ansicht, leiste: string | null }>} */
const ANSICHTEN = {
  ausgaben: { ansicht: ausgabenAnsicht, leiste: 'ausgaben' },
  neu: { ansicht: erfassenAnsicht, leiste: null },
  bearbeiten: { ansicht: erfassenAnsicht, leiste: null },
  saldo: { ansicht: saldoAnsicht, leiste: 'saldo' },
  person: { ansicht: personAnsicht, leiste: 'saldo' },
  auswertung: { ansicht: auswertungAnsicht, leiste: 'auswertung' },
  einstellungen: { ansicht: einstellungenAnsicht, leiste: 'einstellungen' },
  'reise-neu': { ansicht: reiseNeuAnsicht, leiste: null },
  reisen: { ansicht: reisenAnsicht, leiste: null },
};

const LEISTE = [
  { ziel: 'ausgaben', text: 'Ausgaben' },
  { ziel: 'saldo', text: 'Saldo' },
  { ziel: 'auswertung', text: 'Auswertung' },
  { ziel: 'einstellungen', text: 'Einstellungen' },
];

/**
 * Startet die Oberfläche im übergebenen Element.
 * @param {HTMLElement} wurzel
 * @param {import('../kasse.js').Kasse} kasse
 * @param {import('../kurse.js').Kursdienst} kurse
 * @param {() => Date} jetzt
 */
export function oberflaecheStarten(wurzel, kasse, kurse, jetzt) {
  /** @type {string | null} */
  let meldung = kasse.hinweise.length > 0 ? kasse.hinweise.join(' ') : null;

  /** @type {Kontext} */
  const kontext = {
    kasse,
    kurse,
    jetzt,
    gehe: (ziel, optionen) => {
      if (location.hash === `#${ziel}`) zeichnen();
      else if (optionen?.ersetzen) {
        history.replaceState(null, '', `#${ziel}`);
        zeichnen();
      } else location.hash = ziel;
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
    const ergebnis = eintrag.ansicht(kontext, decodeURIComponent(parameter));
    const { inhalt, fuss } = ergebnis instanceof HTMLElement ? { inhalt: ergebnis, fuss: null } : ergebnis;
    const teile = [];
    if (meldung) {
      teile.push(h('p', { class: 'hinweis meldung', role: 'status' }, meldung));
      meldung = null;
    }
    teile.push(inhalt);
    if (eintrag.leiste || fuss) teile.push(leiste(eintrag.leiste, kontext, fuss));
    wurzel.replaceChildren(...teile);
    window.scrollTo(0, 0);
  }

  window.addEventListener('hashchange', zeichnen);
  zeichnen();
}

/**
 * Untere Leiste mit den Bereichen einer Reise, darüber auf Wunsch ein großer Knopf.
 * Ohne aktiven Bereich (z. B. in der Reisenübersicht) nur der Knopf.
 * @param {string | null} aktiv
 * @param {Kontext} kontext
 * @param {HTMLElement | null} fuss
 */
function leiste(aktiv, kontext, fuss) {
  if (aktiv === null) return h('div', { class: 'fuss' }, fuss);
  return h(
    'div',
    { class: 'fuss' },
    fuss,
    h(
      'nav',
      { class: 'leiste', 'aria-label': 'Bereiche' },
      LEISTE.map(({ ziel, text }) =>
        h('button', { type: 'button', 'aria-current': ziel === aktiv ? 'page' : false, onclick: () => kontext.gehe(ziel) }, text),
      ),
    ),
  );
}
