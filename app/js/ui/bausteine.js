// @ts-check
/**
 * Bausteine, die mehrere Ansichten brauchen.
 */
import { betragFehltText } from '../abrechnung.js';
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
 * Hinweis, solange Ausgaben der Betrag fehlt (10h, Variante C); sonst nichts.
 * @param {number} anzahl
 * @param {string} [zusatz]
 */
export function betragFehltHinweis(anzahl, zusatz = '') {
  return anzahl === 0 ? null : h('p', { class: 'hinweis', id: 'betrag-fehlt' }, `${betragFehltText(anzahl)}${zusatz}`);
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
 * Karte oben in den Einstellungen der Reise: der Status und an immer derselben Stelle „Reise abschließen“ oder „Wieder öffnen“ (10i).
 * @param {import('./app.js').Kontext} kontext
 * @param {import('../eintraege.js').Reise} reise
 */
export function statusKarte(kontext, reise) {
  if (reise.abgeschlossen) return abschlussKarte(kontext, reise);
  const { warnung, knopf, fehler } = abschliessenKnopf(kontext, reise, 'link');
  return h(
    'div',
    { class: 'karte abschluss' },
    h('p', {}, statusSchild(kontext.kasse.reiseStatus(reise.id))),
    h('p', { class: 'leise' }, `${warnung}Abgeschlossen lässt sich die Reise nur noch ansehen und teilen.`),
    knopf,
    fehler,
  );
}

/**
 * Bereich „Reise abschließen“ im Saldo einer laufenden Reise.
 * @param {import('./app.js').Kontext} kontext
 * @param {import('../eintraege.js').Reise} reise
 */
export function abschliessenBereich(kontext, reise) {
  const { warnung, knopf, fehler } = abschliessenKnopf(kontext, reise, '');
  return h(
    'div',
    { id: 'abschliessen-bereich' },
    h('h2', {}, 'Reise abschließen'),
    h('p', { class: 'leise' }, `${warnung}Danach lässt sich die Reise ansehen und teilen, aber nicht mehr ändern. Wieder öffnen geht jederzeit.`),
    knopf,
    fehler,
  );
}

/**
 * Knopf „Reise abschließen“. Sind noch Salden offen oder fehlen Beträge, fragt er erst nach; `warnung` nennt den Grund.
 * @param {import('./app.js').Kontext} kontext
 * @param {import('../eintraege.js').Reise} reise
 * @param {string} klasse
 */
function abschliessenKnopf(kontext, reise, klasse) {
  const fehler = h('p', { class: 'fehler', role: 'alert' });
  const saldenOffen = kontext.kasse.abrechnung(reise.id).ueberweisungen.length > 0;
  const betraegeFehlen = kontext.kasse.ausgabenOhneBetrag(reise.id) > 0;
  const warnung = betraegeFehlen ? 'Es fehlen noch Beträge. ' : saldenOffen ? 'Es sind noch Salden offen. ' : '';
  let bestaetigen = false;
  const knopf = h(
    'button',
    {
      type: 'button',
      class: klasse,
      id: 'reise-abschliessen',
      onclick: () => {
        if (warnung !== '' && !bestaetigen) {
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
  return { warnung, knopf, fehler };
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
