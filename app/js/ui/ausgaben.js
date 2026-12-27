// @ts-check
/**
 * Ansicht „Ausgaben“ (Startbildschirm): Reise, Kennzahlen und Liste der Ausgaben nach Tagen; hinter der Lupe die Suche (6c).
 */
import { heute, tagAnzeigen } from '../datum.js';
import { betragAnzeigen } from '../geld.js';
import { betragFehlt } from '../kasse.js';
import { kategorie } from '../kategorien.js';
import { abschlussKarte, betragFehltHinweis, markiert } from './bausteine.js';
import { h } from './dom.js';
import { reiseKopf } from './kopf.js';

/**
 * Offene Suche; bleibt beim Ansehen einer Ausgabe und zurück erhalten, bis „Fertig“ oder eine andere Reise.
 * @type {{ reiseId: string, begriff: string } | null}
 */
let suche = null;

/**
 * @param {import('./app.js').Kontext} kontext
 * @returns {import('./app.js').Seite}
 */
export function ausgabenAnsicht(kontext) {
  const { kasse } = kontext;
  const reise = kasse.aktiveReise();
  if (!reise) return { inhalt: h('div') };
  if (suche && suche.reiseId !== reise.id) suche = null;
  const code = reise.basiswaehrung;
  const buchungen = kasse.buchungenDerReise(reise.id);
  const ich = kasse.ichBin(reise.id);
  const name = (/** @type {string} */ id) => kasse.personen.get(id)?.name ?? '?';
  const heuteTag = heute(kontext.jetzt());

  const { summe, salden } = kasse.abrechnung(reise.id);
  const kennzahlen = h(
    'div',
    { class: 'karte kennzahlen' },
    h('div', { class: 'kennzahl' }, h('div', { class: 'leise' }, 'Gesamt'), h('div', { class: 'wert', id: 'gesamt' }, betragAnzeigen(summe, code))),
    ich ? eigenerSaldo(salden.get(ich.id) ?? 0, code) : null,
  );

  /**
   * Liste nach Tagen; Treffer der Suche sind markiert.
   * @param {import('../eintraege.js').Buchung[]} auswahl
   * @param {string[]} woerter
   */
  const listeBauen = (auswahl, woerter) => {
    /** @type {Map<string, import('../eintraege.js').Buchung[]>} */
    const nachTag = new Map();
    for (const b of auswahl) nachTag.set(b.datum, [...(nachTag.get(b.datum) ?? []), b]);
    return [...nachTag].flatMap(([tag, eintraege]) => [
      h('h2', { class: 'tag' }, tagAnzeigen(tag, heuteTag)),
      h(
        'ul',
        { class: 'liste' },
        eintraege.map((b) => {
          const fuerAlle = b.fuerPersonen.length === reise.personenIds.length;
          const titel = b.art === 'zahlung' ? 'Zahlung' : b.beschreibung || 'Ohne Beschreibung';
          const uhrzeit = b.zeit ? `${b.zeit} · ` : '';
          const unterzeile =
            uhrzeit +
            (b.art === 'zahlung'
              ? `${kasse.zahlerName(b)} → ${kasse.empfaengerName(b)}${b.beschreibung ? ` · ${b.beschreibung}` : ''}`
              : `${kasse.zahlerName(b)} · ${fuerAlle ? 'für alle' : `für ${kasse.empfaengerName(b)}`}`);
          return h(
            'li',
            {},
            h(
              'button',
              { type: 'button', class: `zeilenknopf buchung ${b.art}`, onclick: () => kontext.gehe(`bearbeiten/${b.id}`) },
              h(
                'span',
                { class: 'buchung-text' },
                symbol(b),
                h('span', {}, h('span', { class: 'titel' }, ...markiert(titel, woerter)), h('span', { class: 'unterzeile' }, ...markiert(unterzeile, woerter))),
              ),
              h(
                'span',
                { class: 'betrag-spalte' },
                betragFehlt(b)
                  ? h('span', { class: 'schild fehlt' }, 'Betrag fehlt')
                  : h('span', { class: 'titel' }, ...markiert(betragAnzeigen(b.betrag, b.waehrung), woerter)),
                b.waehrung === code || betragFehlt(b) ? null : h('span', { class: 'unterzeile basis' }, betragAnzeigen(b.betragBasis, code)),
              ),
            ),
          );
        }),
      ),
    ]);
  };

  const liste = h('div', { id: 'ausgaben' });
  const treffer = h('p', { class: 'treffer', id: 'suche-treffer', role: 'status' });
  const listeZeichnen = () => {
    const begriff = suche?.begriff.trim() ?? '';
    if (begriff === '') {
      treffer.textContent = '';
      liste.replaceChildren(...listeBauen(buchungen, []));
      return;
    }
    const gefunden = kasse.buchungenSuchen(reise.id, begriff);
    const summeTreffer = gefunden.filter((b) => b.art === 'ausgabe').reduce((s, b) => s + b.betragBasis, 0);
    treffer.textContent =
      gefunden.length === 0
        ? `Keine Treffer für „${begriff}“.`
        : `${gefunden.length === 1 ? '1 Treffer' : `${gefunden.length} Treffer`} · ${betragAnzeigen(summeTreffer, code)}`;
    liste.replaceChildren(...listeBauen(gefunden, begriff.split(/\s+/)));
  };
  listeZeichnen();

  const sucht = suche !== null;
  const suchfeld = h('input', {
    id: 'suche',
    type: 'search',
    autocomplete: 'off',
    enterKeyHint: 'search',
    placeholder: 'Beschreibung, Betrag, Person …',
    'aria-label': 'Ausgaben durchsuchen',
    value: suche?.begriff ?? '',
    oninput: () => {
      if (suche) suche.begriff = suchfeld.value;
      listeZeichnen();
    },
  });
  const suchZeile = sucht
    ? h(
        'div',
        { class: 'zeile suche-zeile' },
        suchfeld,
        h(
          'button',
          {
            type: 'button',
            class: 'link fest',
            id: 'suche-schliessen',
            onclick: () => {
              suche = null;
              kontext.neuZeichnen();
            },
          },
          'Fertig',
        ),
      )
    : null;
  const lupe =
    !sucht && buchungen.length > 0
      ? h(
          'button',
          {
            type: 'button',
            class: 'link lupe',
            id: 'suche-oeffnen',
            'aria-label': 'Ausgaben durchsuchen',
            onclick: () => {
              suche = { reiseId: reise.id, begriff: '' };
              kontext.neuZeichnen();
              document.getElementById('suche')?.focus();
            },
          },
          '🔍',
        )
      : null;

  const kopf = reiseKopf(kontext, reise);
  const inhalt = h(
    'div',
    { class: 'inhalt' },
    h('div', { class: 'kopf' }, h('h1', {}, 'Ausgaben'), lupe),
    reise.abgeschlossen ? abschlussKarte(kontext, reise) : null,
    sucht ? suchZeile : kennzahlen,
    sucht ? treffer : betragFehltHinweis(kasse.ausgabenOhneBetrag(reise.id)),
    buchungen.length === 0
      ? h('p', { class: 'leise leer' }, reise.abgeschlossen ? 'Keine Ausgaben.' : 'Noch keine Ausgaben. Mit „+ Ausgabe“ geht es los.')
      : liste,
  );
  if (reise.abgeschlossen) return { kopf, inhalt };
  const fuss = h('button', { type: 'button', class: 'haupt', id: 'neue-ausgabe', onclick: () => kontext.gehe('neu') }, '+ Ausgabe');
  return { kopf, inhalt, fuss };
}

/**
 * Symbol der Kategorie als eigene Spalte links (5d, Variante B); Zahlungen haben keine Kategorie und bekommen „⇄“.
 * @param {import('../eintraege.js').Buchung} b
 */
function symbol(b) {
  if (b.art === 'zahlung') return h('span', { class: 'kategorie-symbol zahlung-symbol', 'aria-hidden': 'true' }, '⇄');
  const k = kategorie(b.kategorie);
  return h('span', { class: 'kategorie-symbol', title: k.name, role: 'img', 'aria-label': k.name }, k.symbol);
}

/**
 * @param {number} saldo
 * @param {string} code
 */
function eigenerSaldo(saldo, code) {
  const klasse = saldo > 0 ? 'plus' : saldo < 0 ? 'minus' : '';
  return h(
    'div',
    { class: 'kennzahl rechts' },
    h('div', { class: 'leise' }, 'Dein Saldo'),
    h('div', { class: `wert ${klasse}`, id: 'eigener-saldo' }, `${saldo > 0 ? '+' : ''}${betragAnzeigen(saldo, code)}`),
  );
}
