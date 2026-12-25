// @ts-check
/**
 * Ansicht „Reisen“: alle Reisen mit Status, Zeitraum, Personen, Summe und eigenem Saldo; Antippen öffnet die Reise.
 * Der Papierkorb im Kopf führt zum Löschen.
 */
import { zeitraumAnzeigen } from '../datum.js';
import { betragAnzeigen } from '../geld.js';
import { abgleichSymbol } from './abgleich-symbol.js';
import { ausfuehren, statusSchild } from './bausteine.js';
import { h } from './dom.js';
import { kopfleiste } from './kopf.js';

/**
 * @param {import('./app.js').Kontext} kontext
 * @returns {import('./app.js').Seite}
 */
export function reisenAnsicht(kontext) {
  const { kasse } = kontext;
  const aktiv = kasse.aktiveReise();
  const fehler = h('p', { class: 'fehler', role: 'alert' });

  const liste = h(
    'ul',
    { class: 'liste', id: 'reisen-liste' },
    kasse.reisen().map((reise) =>
      reiseZeile(kasse, reise, {
        'aria-current': reise.id === aktiv?.id ? 'true' : false,
        onclick: () =>
          ausfuehren(fehler, async () => {
            await kasse.reiseWaehlen(reise.id);
            kontext.gehe('ausgaben');
          }),
      }),
    ),
  );

  const loeschen = h(
    'button',
    { type: 'button', class: 'link lupe', id: 'papierkorb', 'aria-label': 'Reisen löschen', onclick: () => kontext.gehe('reisen-loeschen') },
    papierkorb(),
  );
  const inhalt = h('div', { class: 'inhalt' }, fehler, liste);
  const fuss = h('button', { type: 'button', class: 'haupt', id: 'neue-reise', onclick: () => kontext.gehe('reise-neu') }, '+ Neue Reise');
  return { kopf: kopfleiste({ titel: 'Reisen', knopf: loeschen, symbol: abgleichSymbol(kontext) }), inhalt, fuss };
}

/**
 * Zeile einer Reise zum Antippen.
 * @param {import('../kasse.js').Kasse} kasse
 * @param {import('../eintraege.js').Reise} reise
 * @param {Record<string, unknown>} eigenschaften Eigenschaften des Knopfs, vor allem `onclick`.
 * @param {HTMLElement | null} [davor] Steht ganz links, z. B. ein Haken.
 */
export function reiseZeile(kasse, reise, eigenschaften, davor = null) {
  const info = kasse.reiseKurzinfo(reise.id);
  const zeitraum = info.von && info.bis ? zeitraumAnzeigen(info.von, info.bis) : 'Noch keine Ausgaben';
  const personen = info.personen === 1 ? '1 Person' : `${info.personen} Personen`;
  const saldo = info.eigenerSaldo;
  return h(
    'li',
    { class: info.status === 'abgeschlossen' ? 'zu' : '' },
    h(
      'button',
      { type: 'button', class: 'zeilenknopf reise', ...eigenschaften },
      davor,
      h('span', {}, h('span', { class: 'titel' }, h('span', { class: 'reise-name' }, reise.name), statusSchild(info.status)), h('span', { class: 'unterzeile reise-info' }, `${zeitraum} · ${personen}`)),
      h(
        'span',
        { class: 'betrag-spalte' },
        h('span', { class: 'titel reise-summe' }, betragAnzeigen(info.summe, reise.basiswaehrung)),
        saldo === null
          ? null
          : h(
              'span',
              { class: `unterzeile ${saldo > 0 ? 'plus' : saldo < 0 ? 'minus' : ''}` },
              `Dein Saldo ${saldo > 0 ? '+' : ''}${betragAnzeigen(saldo, reise.basiswaehrung)}`,
            ),
      ),
    ),
  );
}

/** Gezeichnet statt als Emoji, damit er die Farbe des Kopfs hat und überall gleich aussieht. */
function papierkorb() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'papierkorb');
  const linien = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  linien.setAttribute('d', 'M4 7h16M9 7V4.5h6V7M6.5 7l.8 12.5h9.4L17.5 7M10 11v5M14 11v5');
  svg.append(linien);
  return svg;
}
