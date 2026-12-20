// @ts-check
/**
 * Ansicht „Ausgaben“ (Startbildschirm): Reise, Kennzahlen und Liste der Ausgaben nach Tagen.
 */
import { heute, tagAnzeigen } from '../datum.js';
import { betragAnzeigen } from '../geld.js';
import { ausfuehren } from './bausteine.js';
import { h } from './dom.js';

/**
 * @param {import('./app.js').Kontext} kontext
 * @returns {HTMLElement | { inhalt: HTMLElement, fuss: HTMLElement }}
 */
export function ausgabenAnsicht(kontext) {
  const { kasse } = kontext;
  const reise = kasse.aktiveReise();
  if (!reise) return h('div');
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

  /** @type {Map<string, import('../eintraege.js').Buchung[]>} */
  const nachTag = new Map();
  for (const b of buchungen) nachTag.set(b.datum, [...(nachTag.get(b.datum) ?? []), b]);

  const liste = [...nachTag].flatMap(([tag, eintraege]) => [
    h('h2', { class: 'tag' }, tagAnzeigen(tag, heuteTag)),
    h(
      'ul',
      { class: 'liste' },
      eintraege.map((b) => {
        const fuerAlle = b.fuerPersonen.length === reise.personenIds.length;
        const titel = b.art === 'zahlung' ? 'Zahlung' : b.beschreibung || 'Ohne Beschreibung';
        const unterzeile =
          b.art === 'zahlung'
            ? `${name(b.bezahltVon)} → ${b.fuerPersonen.map(name).join(', ')}${b.beschreibung ? ` · ${b.beschreibung}` : ''}`
            : `${name(b.bezahltVon)} · ${fuerAlle ? 'für alle' : `für ${b.fuerPersonen.map(name).join(', ')}`}`;
        return h(
          'li',
          {},
          h(
            'button',
            { type: 'button', class: `zeilenknopf buchung ${b.art}`, onclick: () => kontext.gehe(`bearbeiten/${b.id}`) },
            h('span', {}, h('span', { class: 'titel' }, titel), h('span', { class: 'unterzeile' }, unterzeile)),
            h(
              'span',
              { class: 'betrag-spalte' },
              h('span', { class: 'titel' }, betragAnzeigen(b.betragBasis, code)),
              b.waehrung === code ? null : h('span', { class: 'unterzeile original' }, betragAnzeigen(b.betrag, b.waehrung)),
            ),
          ),
        );
      }),
    ),
  ]);

  const inhalt = h(
    'div',
    { class: 'inhalt' },
    reiseKopf(kontext, reise),
    kennzahlen,
    buchungen.length === 0
      ? h('p', { class: 'leise leer' }, 'Noch keine Ausgaben. Mit „+ Ausgabe“ geht es los.')
      : h('div', { id: 'ausgaben' }, liste),
  );
  const fuss = h('button', { type: 'button', class: 'haupt', id: 'neue-ausgabe', onclick: () => kontext.gehe('neu') }, '+ Ausgabe');
  return { inhalt, fuss };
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
