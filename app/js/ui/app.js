// @ts-check
/**
 * Rahmen der Oberfläche: Navigation über die Adresse (#…), damit die Zurück-Taste auf Android funktioniert.
 */
import { h } from './dom.js';
import { abgleichAnsicht } from './abgleich.js';
import { appEinstellungenAnsicht } from './app-einstellungen.js';
import { ausgabenAnsicht } from './ausgaben.js';
import { auswertungAnsicht } from './auswertung.js';
import { einstellungenAnsicht } from './einstellungen.js';
import { erfassenAnsicht } from './erfassen.js';
import { saldoAnsicht } from './saldo.js';
import { reiseNeuAnsicht } from './reise-neu.js';
import { reisenAnsicht } from './reisen.js';
import { reisenLoeschenAnsicht } from './reisen-loeschen.js';
import { personAnsicht } from './person.js';
import { altimportAnsicht } from './altimport.js';
import { kategorienPruefenAnsicht } from './kategorien-pruefen.js';
import { versionenAnsicht } from './versionen.js';

/**
 * Was jede Ansicht zum Arbeiten bekommt.
 * @typedef {object} Kontext
 * @property {import('../kasse.js').Kasse} kasse
 * @property {import('../kurse.js').Kursdienst} kurse
 * @property {import('../abgleich.js').Abgleich} abgleich
 * @property {(tun: () => void) => void} beiAbgleich Ruft `tun` bei jeder Änderung am Abgleich auf, solange die Ansicht steht.
 * @property {() => Date} jetzt Uhr; Tests können sie ersetzen.
 * @property {(ziel: string, optionen?: { ersetzen?: boolean }) => void} gehe Wechselt zur Ansicht, z. B. `ausgaben`.
 *   Mit `ersetzen` ersetzt sie den Eintrag im Verlauf, damit „Zurück“ nicht in ein gespeichertes Formular führt.
 * @property {() => void} neuZeichnen Zeichnet die aktuelle Ansicht mit dem neuen Stand.
 * @property {(text: string) => void} melde Zeigt eine kurze Bestätigung oben an.
 * @property {(text: string, aktion: () => Promise<void>) => void} rueckgaengigAnbieten Zeigt in der nächsten Ansicht
 *   einige Sekunden unten eine Leiste mit dem Text und „Rückgängig“ (6b).
 */

/**
 * Was eine Ansicht liefert: den festen Kopf, ihren Inhalt und auf Wunsch einen Knopf über der unteren Leiste.
 * @typedef {object} Seite
 * @property {HTMLElement} [kopf]
 * @property {HTMLElement} inhalt
 * @property {HTMLElement} [fuss]
 */

/** @typedef {(kontext: Kontext, parameter: string) => Seite} Ansicht */

/** @type {Record<string, { ansicht: Ansicht, leiste: string | null }>} */
const ANSICHTEN = {
  ausgaben: { ansicht: ausgabenAnsicht, leiste: 'ausgaben' },
  neu: { ansicht: erfassenAnsicht, leiste: null },
  bearbeiten: { ansicht: erfassenAnsicht, leiste: null },
  saldo: { ansicht: saldoAnsicht, leiste: 'saldo' },
  person: { ansicht: personAnsicht, leiste: 'saldo' },
  auswertung: { ansicht: auswertungAnsicht, leiste: 'auswertung' },
  kategorien: { ansicht: kategorienPruefenAnsicht, leiste: 'auswertung' },
  einstellungen: { ansicht: einstellungenAnsicht, leiste: 'einstellungen' },
  'reise-neu': { ansicht: reiseNeuAnsicht, leiste: null },
  reisen: { ansicht: reisenAnsicht, leiste: 'reisen' },
  'reisen-loeschen': { ansicht: reisenLoeschenAnsicht, leiste: null },
  'app-einstellungen': { ansicht: appEinstellungenAnsicht, leiste: 'app-einstellungen' },
  versionen: { ansicht: versionenAnsicht, leiste: 'app-einstellungen' },
  import: { ansicht: altimportAnsicht, leiste: null },
  abgleich: { ansicht: abgleichAnsicht, leiste: null },
};

/** Solange es keine Reise gibt, ist das Formular für die erste die Seite „Reisen“. */
const ERSTE_REISE = { ansicht: reiseNeuAnsicht, leiste: 'reisen' };

/** Was auch ohne Reise geht: Ein zweites Handy bekommt seine Reisen erst über Abgleich, Sicherung oder Import. */
const OHNE_REISE = ['abgleich', 'app-einstellungen', 'versionen', 'import'];

/** Seiten, die zu keiner Reise gehören. */
const AUSSERHALB = [...OHNE_REISE, 'reisen', 'reisen-loeschen', 'reise-neu'];

/** Untere Leiste außerhalb einer Reise. */
const APP_LEISTE = [
  { ziel: 'reisen', text: 'Reisen' },
  { ziel: 'app-einstellungen', text: 'Einstellungen' },
];

/** Untere Leiste in einer Reise. */
const REISE_LEISTE = [
  { ziel: 'ausgaben', text: 'Ausgaben' },
  { ziel: 'saldo', text: 'Saldo' },
  { ziel: 'auswertung', text: 'Auswertung' },
  { ziel: 'einstellungen', text: 'Einstellungen' },
];

/**
 * Steht so etwas auf dem Bildschirm, zeichnet der Abgleich ihn nicht neu: Eingaben, „Rückgängig“, Aufgeklapptes und mit
 * `data-bleibt` gekennzeichnet, was sonst verloren ginge, z. B. eine offene Rückfrage.
 */
const BLEIBT = 'input, select, textarea, #rueckgaengig, [aria-expanded="true"], [data-bleibt]';

/** So lange bleibt die Leiste „Rückgängig“ stehen. */
const RUECKGAENGIG_MS = 6000;

/**
 * Startet die Oberfläche im übergebenen Element.
 * @param {HTMLElement} wurzel
 * @param {import('../kasse.js').Kasse} kasse
 * @param {import('../kurse.js').Kursdienst} kurse
 * @param {import('../abgleich.js').Abgleich} abgleich
 * @param {() => Date} jetzt
 * @returns {{ auffrischen: () => void }} `auffrischen` zeigt neue Daten vom Abgleich, außer es ginge dabei etwas
 *   verloren (siehe `BLEIBT`); dann zeigt die nächste Ansicht die neuen Daten.
 */
export function oberflaecheStarten(wurzel, kasse, kurse, abgleich, jetzt) {
  /** @type {string | null} */
  let meldung = kasse.hinweise.length > 0 ? kasse.hinweise.join(' ') : null;
  /** Meldung, die gerade auf dem Bildschirm steht. @type {string | null} */
  let gezeigt = null;
  /** @type {{ text: string, aktion: () => Promise<void> } | null} */
  let angebot = null;
  /** Steht „Neue Reise“ nur da, weil es noch keine Reise gibt? */
  let ohneReise = false;
  /** Reise, zu der die Seite auf dem Bildschirm gehört. @type {import('../eintraege.js').Reise | null} */
  let gezeigteReise = null;
  const gezeigteIstWeg = () => gezeigteReise !== null && !kasse.reisen().some((r) => r.id === gezeigteReise?.id);
  /** Was die aktuelle Ansicht bei Änderungen am Abgleich tut. @type {(() => void)[]} */
  let beiAbgleich = [];
  abgleich.beobachten(() => beiAbgleich.forEach((tun) => tun()));

  /** @type {Kontext} */
  const kontext = {
    kasse,
    kurse,
    abgleich,
    beiAbgleich: (tun) => {
      beiAbgleich.push(tun);
    },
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
    rueckgaengigAnbieten: (text, aktion) => {
      angebot = { text, aktion };
    },
  };

  function zeichnen() {
    let [name = '', parameter = ''] = location.hash.replace(/^#/, '').split('/');
    if (gezeigteReise && gezeigteIstWeg()) {
      // Sonst stünde hier ohne ein Wort die nächste Reise.
      meldung ??= `„${gezeigteReise.name}“ wurde auf einem anderen Handy gelöscht.`;
      if (!AUSSERHALB.includes(name)) {
        name = 'reisen';
        history.replaceState(null, '', '#reisen');
      }
    }
    ohneReise = kasse.reisen().length === 0 && !OHNE_REISE.includes(name);
    gezeigteReise = AUSSERHALB.includes(name) ? null : (kasse.aktiveReise() ?? null);
    beiAbgleich = [];
    const eintrag = ohneReise ? ERSTE_REISE : (ANSICHTEN[name] ?? ANSICHTEN.ausgaben);
    if (!eintrag) return;
    const { kopf, inhalt, fuss } = eintrag.ansicht(kontext, decodeURIComponent(parameter));
    /** @type {HTMLElement[]} */
    const teile = kopf ? [kopf] : [];
    if (meldung) teile.push(h('p', { class: 'hinweis meldung', role: 'status' }, meldung));
    gezeigt = meldung;
    meldung = null;
    teile.push(inhalt);
    const rueckgaengig = angebot ? rueckgaengigLeiste(angebot) : null;
    angebot = null;
    if (eintrag.leiste || fuss || rueckgaengig) teile.push(leiste(eintrag.leiste, kontext, fuss, rueckgaengig));
    wurzel.replaceChildren(...teile);
    window.scrollTo(0, 0);
  }

  window.addEventListener('hashchange', zeichnen);
  zeichnen();
  return {
    auffrischen: () => {
      const getippt = [...wurzel.querySelectorAll('input')].some((e) => e.type === 'text' && e.value !== '');
      const personen = wurzel.querySelector('#personen-auswahl button');
      const ersteReisen = ohneReise && !getippt && !personen && kasse.reisen().length > 0;
      if (!ersteReisen && wurzel.querySelector(BLEIBT)) return;
      const stelle = window.scrollY;
      if (!gezeigteIstWeg()) meldung ??= gezeigt;
      zeichnen();
      window.scrollTo(0, stelle);
    },
  };
}

/**
 * Untere Leiste mit den Bereichen der Reise oder der App, darüber auf Wunsch ein großer Knopf.
 * Ohne aktiven Bereich (in Formularen) nur der Knopf.
 * @param {string | null} aktiv
 * @param {Kontext} kontext
 * @param {HTMLElement | undefined} fuss
 * @param {HTMLElement | null} rueckgaengig
 */
function leiste(aktiv, kontext, fuss, rueckgaengig) {
  if (aktiv === null) return h('div', { class: 'fuss' }, rueckgaengig, fuss);
  return h(
    'div',
    { class: 'fuss' },
    rueckgaengig,
    fuss,
    h(
      'nav',
      { class: 'leiste', 'aria-label': 'Bereiche' },
      (APP_LEISTE.some((b) => b.ziel === aktiv) ? APP_LEISTE : REISE_LEISTE).map(({ ziel, text }) =>
        h('button', { type: 'button', 'aria-current': ziel === aktiv ? 'page' : false, onclick: () => kontext.gehe(ziel) }, text),
      ),
    ),
  );
}

/**
 * Leiste über dem großen Knopf: was gerade passiert ist und „Rückgängig“. Verschwindet nach einigen Sekunden
 * oder nach dem Antippen.
 * @param {{ text: string, aktion: () => Promise<void> }} angebot
 */
function rueckgaengigLeiste({ text, aktion }) {
  const element = h(
    'div',
    { class: 'rueckgaengig', id: 'rueckgaengig', role: 'status' },
    h('span', {}, text),
    h(
      'button',
      {
        type: 'button',
        class: 'link',
        onclick: () => {
          element.remove();
          void aktion();
        },
      },
      'Rückgängig',
    ),
  );
  setTimeout(() => element.remove(), RUECKGAENGIG_MS);
  return element;
}
