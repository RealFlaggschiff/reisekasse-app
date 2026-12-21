// @ts-check
/**
 * Ansicht „Ausgaben“ (Startbildschirm): Reise, Kennzahlen und Liste der Ausgaben nach Tagen.
 */
import { heute, tagAnzeigen } from '../datum.js';
import { betragAnzeigen } from '../geld.js';
import { kategorie } from '../kategorien.js';
import { abschlussKarte } from './bausteine.js';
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
        const uhrzeit = b.zeit ? `${b.zeit} · ` : '';
        const unterzeile =
          uhrzeit +
          (b.art === 'zahlung'
            ? `${name(b.bezahltVon)} → ${b.fuerPersonen.map(name).join(', ')}${b.beschreibung ? ` · ${b.beschreibung}` : ''}`
            : `${name(b.bezahltVon)} · ${fuerAlle ? 'für alle' : `für ${b.fuerPersonen.map(name).join(', ')}`}`);
        return h(
          'li',
          {},
          h(
            'button',
            { type: 'button', class: `zeilenknopf buchung ${b.art}`, onclick: () => kontext.gehe(`bearbeiten/${b.id}`) },
            h('span', { class: 'buchung-text' }, symbol(b), h('span', {}, h('span', { class: 'titel' }, titel), h('span', { class: 'unterzeile' }, unterzeile))),
            h(
              'span',
              { class: 'betrag-spalte' },
              h('span', { class: 'titel' }, betragAnzeigen(b.betrag, b.waehrung)),
              b.waehrung === code ? null : h('span', { class: 'unterzeile basis' }, betragAnzeigen(b.betragBasis, code)),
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
    reise.abgeschlossen ? abschlussKarte(kontext, reise) : null,
    kennzahlen,
    buchungen.length === 0
      ? h('p', { class: 'leise leer' }, reise.abgeschlossen ? 'Keine Ausgaben.' : 'Noch keine Ausgaben. Mit „+ Ausgabe“ geht es los.')
      : h('div', { id: 'ausgaben' }, liste),
  );
  if (reise.abgeschlossen) return inhalt;
  const fuss = h('button', { type: 'button', class: 'haupt', id: 'neue-ausgabe', onclick: () => kontext.gehe('neu') }, '+ Ausgabe');
  return { inhalt, fuss };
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

/**
 * Kopf mit dem Namen der Reise und dem Weg zur Reisenübersicht.
 * @param {import('./app.js').Kontext} kontext
 * @param {import('../eintraege.js').Reise} reise
 */
function reiseKopf(kontext, reise) {
  return h(
    'div',
    {},
    h('button', { type: 'button', class: 'link zurueck', id: 'zu-reisen', onclick: () => kontext.gehe('reisen') }, '‹ Reisen'),
    h('h1', { id: 'reise-titel' }, reise.name),
  );
}
