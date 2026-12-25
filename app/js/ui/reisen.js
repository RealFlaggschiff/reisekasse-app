// @ts-check
/**
 * Ansicht „Reisen“: alle Reisen mit Status, Zeitraum, Personen, Summe und eigenem Saldo; Antippen öffnet die Reise.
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
    kasse.reisen().map((reise) => {
      const info = kasse.reiseKurzinfo(reise.id);
      const zeitraum = info.von && info.bis ? zeitraumAnzeigen(info.von, info.bis) : 'Noch keine Ausgaben';
      const personen = info.personen === 1 ? '1 Person' : `${info.personen} Personen`;
      const saldo = info.eigenerSaldo;
      return h(
        'li',
        { class: info.status === 'abgeschlossen' ? 'zu' : '' },
        h(
          'button',
          {
            type: 'button',
            class: 'zeilenknopf reise',
            'aria-current': reise.id === aktiv?.id ? 'true' : false,
            onclick: () =>
              ausfuehren(fehler, async () => {
                await kasse.reiseWaehlen(reise.id);
                kontext.gehe('ausgaben');
              }),
          },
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
    }),
  );

  const inhalt = h('div', { class: 'inhalt' }, fehler, liste);
  const fuss = h('button', { type: 'button', class: 'haupt', id: 'neue-reise', onclick: () => kontext.gehe('reise-neu') }, '+ Neue Reise');
  return { kopf: kopfleiste({ titel: 'Reisen', symbol: abgleichSymbol(kontext) }), inhalt, fuss };
}
