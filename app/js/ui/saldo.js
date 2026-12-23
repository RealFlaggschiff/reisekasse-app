// @ts-check
/**
 * Ansicht „Saldo“: wer vorne und wer hinten liegt, und wie mit möglichst wenigen Überweisungen ausgeglichen wird.
 */
import { abrechnungsText } from '../abrechnung.js';
import { betragAnzeigen } from '../geld.js';
import { abschliessenBereich, abschlussKarte, ausfuehren, reiseZeile } from './bausteine.js';
import { h } from './dom.js';
import { mailAdresse, teilen } from './teilen.js';

/**
 * @param {import('./app.js').Kontext} kontext
 * @returns {HTMLElement | { inhalt: HTMLElement, fuss: HTMLElement }}
 */
export function saldoAnsicht(kontext) {
  const { kasse } = kontext;
  const reise = kasse.aktiveReise();
  if (!reise) return h('div');
  const code = reise.basiswaehrung;
  const { salden, ueberweisungen } = kasse.abrechnung(reise.id);
  const ich = kasse.ichBin(reise.id);
  const name = (/** @type {string} */ id) => kasse.personen.get(id)?.name ?? '?';
  const fehler = h('p', { class: 'fehler', role: 'alert' });

  const saldenListe = h(
    'ul',
    { class: 'liste', id: 'salden' },
    [...salden].map(([id, saldo]) =>
      h(
        'li',
        { class: 'zeile-saldo' },
        h(
          'button',
          { type: 'button', class: 'zeilenknopf mehr', 'aria-label': `Saldo von ${name(id)} nachvollziehen`, onclick: () => kontext.gehe(`person/${id}`) },
          h('span', {}, name(id), id === ich?.id ? h('span', { class: 'leise' }, ' (du)') : null),
          h('span', { class: `betrag-spalte ${saldo > 0 ? 'plus' : saldo < 0 ? 'minus' : ''}` }, `${saldo > 0 ? '+' : ''}${betragAnzeigen(saldo, code)}`),
        ),
      ),
    ),
  );

  const vorschlaege =
    ueberweisungen.length === 0
      ? h('p', { class: 'karte', id: 'quitt' }, 'Alle sind quitt.')
      : h(
          'div',
          { id: 'ueberweisungen' },
          ueberweisungen.map((u) => {
            let bestaetigen = false;
            return h(
              'div',
              { class: 'karte ueberweisung' },
              h('div', { class: 'kopf' }, h('span', {}, `${name(u.von)} → ${name(u.an)}`), h('strong', {}, betragAnzeigen(u.betrag, code))),
              reise.abgeschlossen
                ? null
                : h(
                    'button',
                    {
                      type: 'button',
                      class: 'link bezahlt',
                      onclick: (/** @type {MouseEvent} */ e) => {
                        const knopf = /** @type {HTMLButtonElement} */ (e.currentTarget);
                        if (!bestaetigen) {
                          bestaetigen = true;
                          knopf.dataset.bleibt = '';
                          knopf.textContent = `Hat ${name(u.von)} überwiesen? Ja, erfassen`;
                          return;
                        }
                        void ausfuehren(fehler, async () => {
                          await kasse.ausgleichErfassen(reise.id, u, kontext.jetzt());
                          kontext.melde(`Zahlung von ${name(u.von)} an ${name(u.an)} erfasst.`);
                          kontext.neuZeichnen();
                        });
                      },
                    },
                    'Als bezahlt erfassen',
                  ),
            );
          }),
        );

  const status = h('p', { class: 'leise', role: 'status', id: 'teilen-status' });
  /** @type {import('../abrechnung.js').Umfang} */
  let umfang = 'kurz';
  /** @type {[import('../abrechnung.js').Umfang, string][]} */
  const umfaenge = [
    ['kurz', 'Kurz'],
    ['ausfuehrlich', 'Mit allen Ausgaben'],
  ];
  const titel = `Reisekasse: ${reise.name}`;
  const perMail = h('a', { class: 'knopf', id: 'per-mail', href: mailAdresse(titel, abrechnungsText(kasse, reise.id, umfang)) }, 'Per Mail');
  const umfangWahl = h(
    'div',
    { class: 'chips', id: 'teilen-umfang', role: 'group', 'aria-label': 'Was teilen?' },
    umfaenge.map(([wert, text]) =>
      h(
        'button',
        {
          type: 'button',
          class: 'chip',
          'aria-pressed': String(wert === umfang),
          onclick: (/** @type {MouseEvent} */ e) => {
            umfang = wert;
            perMail.href = mailAdresse(titel, abrechnungsText(kasse, reise.id, umfang));
            const gewaehlt = /** @type {HTMLButtonElement} */ (e.currentTarget);
            for (const knopf of umfangWahl.children) knopf.setAttribute('aria-pressed', String(knopf === gewaehlt));
          },
        },
        text,
      ),
    ),
  );
  const fuss = h(
    'button',
    {
      type: 'button',
      class: 'haupt',
      id: 'teilen',
      onclick: () =>
        ausfuehren(fehler, async () => {
          status.textContent = '';
          const ergebnis = await teilen(titel, abrechnungsText(kasse, reise.id, umfang));
          if (ergebnis === 'kopiert') status.textContent = 'Abrechnung kopiert. Jetzt in WhatsApp oder Mail einfügen.';
        }),
    },
    'Abrechnung teilen',
  );

  const inhalt = h(
    'div',
    { class: 'inhalt' },
    reiseZeile(kontext, reise),
    h('h1', {}, 'Saldo'),
    reise.abgeschlossen ? abschlussKarte(kontext, reise) : null,
    h('p', { class: 'leise' }, 'Plus: bekommt Geld zurück. Minus: muss noch zahlen. Antippen zeigt, wie der Saldo zustande kommt.'),
    saldenListe,
    h(
      'h2',
      {},
      'So wird ausgeglichen',
      ueberweisungen.length > 0 ? h('span', { class: 'leise' }, ` (${ueberweisungen.length} ${ueberweisungen.length === 1 ? 'Überweisung' : 'Überweisungen'})`) : null,
    ),
    vorschlaege,
    fehler,
    h('p', { class: 'leise' }, `Alle Beträge in ${code}, der Basiswährung der Reise.`),
    reise.abgeschlossen ? null : abschliessenBereich(kontext, reise),
    h('h2', {}, 'Abrechnung teilen'),
    h('p', { class: 'leise' }, 'Kurz: Salden und Überweisungen. Mit allen Ausgaben: zusätzlich je Person, was sie bezahlt und verbraucht hat.'),
    umfangWahl,
    h('p', { class: 'leise' }, 'Beim Teilen verlässt die Abrechnung das Gerät unverschlüsselt, zum Beispiel über WhatsApp oder Mail.'),
    perMail,
    status,
  );
  return { inhalt, fuss };
}
