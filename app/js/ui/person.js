// @ts-check
/**
 * Ansicht „Saldo von …“: wie der Saldo einer Person zustande kommt. Bezahlt, Verbraucht und Zahlungen
 * mit Einzelposten, oben die Rechnung. Antippen eines Postens öffnet die Buchung.
 */
import { teilVon, zahlerVon } from '../berechnung.js';
import { heute, tagAnzeigen } from '../datum.js';
import { betragAnzeigen } from '../geld.js';
import { KassenFehler } from '../kasse.js';
import { reiseZeile } from './bausteine.js';
import { h } from './dom.js';

/**
 * @param {import('./app.js').Kontext} kontext
 * @param {string} personId
 * @returns {HTMLElement}
 */
export function personAnsicht(kontext, personId) {
  const { kasse } = kontext;
  const reise = kasse.aktiveReise();
  if (!reise) return h('div');
  const code = reise.basiswaehrung;
  const zurueck = reiseZeile(kontext, reise, { id: 'zu-saldo', ziel: 'saldo', text: 'Saldo' });
  /** @type {ReturnType<typeof kasse.saldoNachvollziehen>} */
  let r;
  try {
    r = kasse.saldoNachvollziehen(reise.id, personId);
  } catch (f) {
    if (!(f instanceof KassenFehler)) throw f;
    return h('div', { class: 'inhalt' }, zurueck, h('h1', {}, 'Saldo'), h('p', { class: 'fehler' }, f.message));
  }
  const name = (/** @type {string} */ id) => kasse.personen.get(id)?.name ?? '?';
  const heuteTag = heute(kontext.jetzt());
  const geld = (/** @type {number} */ betrag) => betragAnzeigen(betrag, code);
  const mitVorzeichen = (/** @type {number} */ betrag) => `${betrag > 0 ? '+' : ''}${geld(betrag)}`;
  const farbe = (/** @type {number} */ betrag) => (betrag > 0 ? 'plus' : betrag < 0 ? 'minus' : '');
  /** @param {import('../eintraege.js').Buchung} b */
  const wann = (b) => `${tagAnzeigen(b.datum, heuteTag)}${b.zeit ? ` · ${b.zeit}` : ''}`;
  /** @param {import('../eintraege.js').Buchung} b */
  const original = (b) => (b.waehrung === code ? '' : ` · ${betragAnzeigen(b.betrag, b.waehrung)}`);

  /** @param {import('../eintraege.js').Buchung} b */
  const vomKonto = (b) => (zahlerVon(b).length > 1 ? ` · ${teilVon(zahlerVon(b).length)} von ${geld(b.betragBasis)}, gemeinsames Konto` : '');

  /**
   * @param {string} id
   * @param {string} titel
   * @param {{ buchung: import('../eintraege.js').Buchung, titel: string, unterzeile: string, betrag: string, klasse?: string }[]} posten
   */
  function abschnitt(id, titel, posten) {
    if (posten.length === 0) return null;
    return [
      h('h2', {}, titel),
      h(
        'ul',
        { class: 'liste', id },
        posten.map((p) =>
          h(
            'li',
            {},
            h(
              'button',
              { type: 'button', class: `zeilenknopf buchung ${p.buchung.art}`, onclick: () => kontext.gehe(`bearbeiten/${p.buchung.id}`) },
              h('span', {}, h('span', { class: 'titel' }, p.titel), h('span', { class: 'unterzeile' }, p.unterzeile)),
              h('span', { class: `betrag-spalte ${p.klasse ?? ''}` }, p.betrag),
            ),
          ),
        ),
      ),
    ];
  }

  /**
   * @param {string} text
   * @param {number} betrag
   * @param {string} [klasse]
   */
  const rechnungsZeile = (text, betrag, klasse = '') =>
    h('div', { class: `zeile-rechnung ${klasse}` }, h('span', {}, text), h('span', { class: farbe(betrag) }, mitVorzeichen(betrag)));
  const rechnung = h(
    'div',
    { class: 'karte', id: 'rechnung' },
    rechnungsZeile('Bezahlt', r.summeBezahlt),
    rechnungsZeile('Verbraucht', -r.summeVerbraucht),
    r.zahlungen.length > 0 ? rechnungsZeile('Zahlungen', r.summeZahlungen) : null,
    rechnungsZeile('Saldo', r.saldo, 'summe'),
  );

  const leer = r.bezahlt.length + r.verbraucht.length + r.zahlungen.length === 0;
  return h(
    'div',
    { class: 'inhalt' },
    zurueck,
    h('h1', {}, `Saldo von ${name(personId)}`),
    h('p', { class: 'leise' }, 'Bezahlt minus Verbraucht, dazu geleistete und erhaltene Zahlungen.'),
    rechnung,
    leer ? h('p', { class: 'leise leer' }, 'Noch keine Ausgaben mit dieser Person.') : null,
    abschnitt(
      'bezahlt',
      'Bezahlt',
      r.bezahlt.map(({ buchung: b, betrag }) => ({
        buchung: b,
        titel: b.beschreibung || 'Ohne Beschreibung',
        unterzeile: `${wann(b)}${original(b)}${vomKonto(b)}`,
        betrag: geld(betrag),
      })),
    ),
    abschnitt(
      'verbraucht',
      'Verbraucht',
      r.verbraucht.map(({ buchung: b, betrag }) => ({
        buchung: b,
        titel: b.beschreibung || 'Ohne Beschreibung',
        unterzeile: `${wann(b)} · ${b.fuerPersonen.length === 1 ? 'allein' : `Anteil an ${geld(b.betragBasis)} für ${b.fuerPersonen.length}`}`,
        betrag: geld(-betrag),
      })),
    ),
    abschnitt(
      'zahlungen',
      'Zahlungen',
      r.zahlungen.map(({ buchung: b, betrag }) => ({
        buchung: b,
        titel: kasse.zahlungText(b, betrag),
        unterzeile: `${wann(b)}${original(b)}${b.beschreibung ? ` · ${b.beschreibung}` : ''}`,
        betrag: mitVorzeichen(betrag),
        klasse: farbe(betrag),
      })),
    ),
  );
}
