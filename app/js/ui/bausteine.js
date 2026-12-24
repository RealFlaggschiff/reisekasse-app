// @ts-check
/**
 * Bausteine, die mehrere Ansichten brauchen.
 */
import { AbgleichsFehler } from '../github.js';
import { VerschluesselungsFehler } from '../verschluesselung.js';
import { heute, tagKurz } from '../datum.js';
import { KassenFehler } from '../kasse.js';
import { KATEGORIEN } from '../kategorien.js';
import { h } from './dom.js';

/**
 * Führt eine Änderung aus und zeigt eine Eingabe-Meldung im Fehlerfeld statt abzustürzen.
 * Unerwartete Fehler werden zusätzlich in der Konsole protokolliert.
 * @param {HTMLElement} fehlerfeld
 * @param {() => Promise<void>} aktion
 */
export async function ausfuehren(fehlerfeld, aktion) {
  fehlerfeld.textContent = '';
  try {
    await aktion();
  } catch (fehler) {
    if (fehler instanceof KassenFehler || fehler instanceof AbgleichsFehler || fehler instanceof VerschluesselungsFehler) {
      fehlerfeld.textContent = fehler.message;
    } else {
      fehlerfeld.textContent = 'Das hat nicht geklappt. Bitte noch einmal versuchen.';
      console.error(fehler);
    }
  }
}

/**
 * Text mit markierten Suchwörtern. Markiert wird, was wörtlich vorkommt (ohne Groß- und Kleinschreibung);
 * Treffer über Umlaute („kase“ für „Käse“) zählen trotzdem, sind aber nicht markiert.
 * @param {string} text
 * @param {string[]} woerter
 * @returns {(string | HTMLElement)[]}
 */
export function markiert(text, woerter) {
  const muster = woerter.filter((w) => w !== '').map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (muster.length === 0) return [text];
  // Mit einer Gruppe im Muster stehen die Treffer an den ungeraden Stellen.
  return text
    .split(new RegExp(`(${muster.join('|')})`, 'gi'))
    .map((teil, i) => (i % 2 === 1 ? h('mark', {}, teil) : teil))
    .filter((teil) => teil !== '');
}

/** @param {number} anzahl */
export function ausgabenAnzahl(anzahl) {
  return anzahl === 1 ? '1 Ausgabe' : `${anzahl} Ausgaben`;
}

/**
 * Auswahlknöpfe für alle Kategorien.
 * @param {string} gewaehlt Kennung der gedrückten Kategorie.
 * @param {(id: string) => void} beiWahl
 * @returns {HTMLElement[]}
 */
export function kategorieChips(gewaehlt, beiWahl) {
  return KATEGORIEN.map((k) =>
    h('button', { type: 'button', class: 'chip', 'aria-pressed': String(k.id === gewaehlt), onclick: () => beiWahl(k.id) }, `${k.symbol} ${k.name}`),
  );
}

/**
 * Zeile über dem Titel jeder Seite einer Reise (4j, Variante B): Weg zurück links, Name der Reise rechts.
 * @param {import('./app.js').Kontext} kontext
 * @param {import('../eintraege.js').Reise} reise
 * @param {{ id: string, ziel: string, text: string }} [zurueck]
 */
export function reiseZeile(kontext, reise, zurueck = { id: 'zu-reisen', ziel: 'reisen', text: 'Reisen' }) {
  return h(
    'div',
    { class: 'reise-zeile' },
    h('button', { type: 'button', class: 'link zurueck', id: zurueck.id, onclick: () => kontext.gehe(zurueck.ziel) }, `‹ ${zurueck.text}`),
    h('span', { class: 'leise reise-hier' }, reise.name),
  );
}

/** @type {Record<import('../kasse.js').ReiseStatus, string>} */
const STATUS_TEXT = { laeuft: 'Läuft', ausgeglichen: 'Ausgeglichen', abgeschlossen: 'Abgeschlossen' };

/**
 * Schild mit dem Status einer Reise (6a, Variante B).
 * @param {import('../kasse.js').ReiseStatus} status
 */
export function statusSchild(status) {
  return h('span', { class: `schild ${status}` }, STATUS_TEXT[status]);
}

/**
 * Karte oben in einer abgeschlossenen Reise: seit wann, was noch geht, und „Wieder öffnen“.
 * @param {import('./app.js').Kontext} kontext
 * @param {import('../eintraege.js').Reise} reise
 */
export function abschlussKarte(kontext, reise) {
  const fehler = h('p', { class: 'fehler', role: 'alert' });
  const seit = reise.abgeschlossen ? ` am ${tagKurz(heute(new Date(reise.abgeschlossen)))}` : '';
  return h(
    'div',
    { class: 'karte abschluss', id: 'abschluss' },
    h('p', {}, statusSchild('abgeschlossen'), seit),
    h('p', { class: 'leise' }, 'Ansehen und teilen geht weiter. Zum Ändern zuerst wieder öffnen.'),
    wiederOeffnenKnopf(kontext, reise, fehler),
    fehler,
  );
}

/**
 * @param {import('./app.js').Kontext} kontext
 * @param {import('../eintraege.js').Reise} reise
 * @param {HTMLElement} fehler
 */
function wiederOeffnenKnopf(kontext, reise, fehler) {
  return h(
    'button',
    {
      type: 'button',
      class: 'link',
      id: 'wieder-oeffnen',
      onclick: () =>
        ausfuehren(fehler, async () => {
          await kontext.kasse.reiseWiederOeffnen(reise.id);
          kontext.melde('Reise wieder geöffnet.');
          kontext.neuZeichnen();
        }),
    },
    'Wieder öffnen',
  );
}

/**
 * Bereich „Reise abschließen“ für eine laufende Reise. Sind noch Salden offen, fragt der Knopf erst nach.
 * @param {import('./app.js').Kontext} kontext
 * @param {import('../eintraege.js').Reise} reise
 */
export function abschliessenBereich(kontext, reise) {
  const fehler = h('p', { class: 'fehler', role: 'alert' });
  const offen = kontext.kasse.abrechnung(reise.id).ueberweisungen.length > 0;
  let bestaetigen = false;
  const knopf = h(
    'button',
    {
      type: 'button',
      id: 'reise-abschliessen',
      onclick: () => {
        if (offen && !bestaetigen) {
          bestaetigen = true;
          knopf.dataset.bleibt = '';
          knopf.textContent = 'Trotzdem abschließen?';
          return;
        }
        void ausfuehren(fehler, async () => {
          await kontext.kasse.reiseAbschliessen(reise.id);
          kontext.melde('Reise abgeschlossen.');
          kontext.neuZeichnen();
        });
      },
    },
    'Reise abschließen',
  );
  return h(
    'div',
    { id: 'abschliessen-bereich' },
    h('h2', {}, 'Reise abschließen'),
    h(
      'p',
      { class: 'leise' },
      `${offen ? 'Es sind noch Salden offen. ' : ''}Danach lässt sich die Reise ansehen und teilen, aber nicht mehr ändern. Wieder öffnen geht jederzeit.`,
    ),
    knopf,
    fehler,
  );
}

/**
 * Namen als Aufzählung, z. B. „Mia, Jonas und Lena“.
 * @param {readonly string[]} namen
 */
export function aufzaehlung(namen) {
  return namen.length < 2 ? namen.join('') : `${namen.slice(0, -1).join(', ')} und ${namen.at(-1)}`;
}

/**
 * Textfeld für Namen und Geheimes: ohne Vorschläge, Großschreibung und Rechtschreibprüfung, die manche Browser im Netz machen.
 * @param {Record<string, unknown>} eigenschaften
 */
export function textfeld(eigenschaften) {
  const feld = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'none', ...eigenschaften });
  feld.setAttribute('spellcheck', 'false');
  feld.setAttribute('autocorrect', 'off');
  return feld;
}

/**
 * Feld für Token oder Passphrase mit einem Knopf zum Anzeigen und Verbergen.
 * @param {{ id: string, value?: string, placeholder?: string }} eigenschaften
 * @param {boolean} sichtbar
 */
export function geheimfeld(eigenschaften, sichtbar) {
  const feld = textfeld({ ...eigenschaften, type: sichtbar ? 'text' : 'password' });
  const knopf = h(
    'button',
    {
      type: 'button',
      class: 'fest',
      id: `${eigenschaften.id}-zeigen`,
      onclick: () => {
        feld.type = feld.type === 'password' ? 'text' : 'password';
        knopf.textContent = feld.type === 'password' ? 'Anzeigen' : 'Verbergen';
      },
    },
    sichtbar ? 'Verbergen' : 'Anzeigen',
  );
  return { feld, zeile: h('div', { class: 'zeile' }, feld, knopf) };
}
