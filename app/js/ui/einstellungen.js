// @ts-check
/**
 * Ansicht „Einstellungen“: aktuelle Reise, ihre Personen, „Ich bin …“ und alle Reisen.
 */
import { waehrungen } from '../geld.js';
import { ausfuehren, waehrungsAuswahl } from './bausteine.js';
import { h } from './dom.js';

/**
 * @param {import('./app.js').Kontext} kontext
 * @returns {HTMLElement}
 */
export function einstellungenAnsicht(kontext) {
  const { kasse } = kontext;
  const reise = kasse.aktiveReise();
  if (!reise) return h('div');
  const fehler = h('p', { class: 'fehler', role: 'alert' });

  /** @param {() => Promise<void>} aktion */
  const aendern = (aktion) =>
    ausfuehren(fehler, async () => {
      await aktion();
      kontext.neuZeichnen();
    });

  const hatBuchungen = kasse.buchungenDerReise(reise.id).length > 0;
  const name = h('input', {
    id: 'reise-name',
    type: 'text',
    value: reise.name,
    autocomplete: 'off',
    onchange: () => aendern(() => kasse.reiseAendern(reise.id, { name: name.value })),
  });
  const waehrung = waehrungsAuswahl('reise-waehrung', reise.basiswaehrung, waehrungen());
  waehrung.disabled = hatBuchungen;
  waehrung.addEventListener('change', () => aendern(() => kasse.reiseAendern(reise.id, { basiswaehrung: waehrung.value })));

  const personen = kasse.personenDerReise(reise);
  const neuePerson = h('input', { id: 'person-name', type: 'text', autocomplete: 'off', placeholder: 'Name' });
  const ichBin = kasse.ichBin(reise.id);
  const ichBinAuswahl = h(
    'select',
    {
      id: 'ich-bin',
      onchange: (/** @type {Event} */ e) => {
        const wert = /** @type {HTMLSelectElement} */ (e.target).value;
        void aendern(() => kasse.ichBinSetzen(reise.id, wert === '' ? null : wert));
      },
    },
    h('option', { value: '', selected: !ichBin }, 'Nicht festgelegt'),
    personen.map((p) => h('option', { value: p.id, selected: ichBin?.id === p.id }, p.name)),
  );
  const fruehere = kasse.personenAusFrueherenReisen(reise);

  return h(
    'div',
    { class: 'inhalt' },
    h('h1', {}, 'Einstellungen'),
    fehler,

    h('h2', {}, 'Reise'),
    h('label', { for: 'reise-name' }, 'Name der Reise'),
    name,
    h('label', { for: 'reise-waehrung' }, 'Basiswährung'),
    waehrung,
    hatBuchungen ? h('p', { class: 'leise' }, 'Lässt sich nur ändern, solange die Reise keine Ausgaben hat.') : null,

    h('h2', {}, 'Personen'),
    h('p', { class: 'leise' }, 'Zum Umbenennen auf einen Namen tippen.'),
    h(
      'ul',
      { class: 'liste', id: 'personen' },
      personen.map((p) => {
        const feld = h('input', {
          type: 'text',
          value: p.name,
          'aria-label': `Name von ${p.name}`,
          onchange: () => aendern(() => kasse.personUmbenennen(p.id, feld.value)),
        });
        return h(
          'li',
          {},
          feld,
          h(
            'button',
            {
              type: 'button',
              class: 'fest gefahr',
              'aria-label': `${p.name} entfernen`,
              onclick: () => aendern(() => kasse.personEntfernen(reise.id, p.id)),
            },
            'Entfernen',
          ),
        );
      }),
    ),
    h(
      'form',
      {
        class: 'zeile abstand',
        onsubmit: (/** @type {SubmitEvent} */ e) => {
          e.preventDefault();
          void aendern(async () => {
            await kasse.personHinzufuegen(reise.id, neuePerson.value);
          });
        },
      },
      neuePerson,
      h('button', { type: 'submit', class: 'fest', id: 'person-hinzufuegen' }, 'Hinzufügen'),
    ),
    fruehere.length > 0
      ? h(
          'div',
          {},
          h('p', { class: 'leise' }, 'Aus früheren Reisen:'),
          h(
            'div',
            { class: 'chips', id: 'fruehere-personen' },
            fruehere.map((p) =>
              h('button', { type: 'button', class: 'chip', onclick: () => aendern(() => kasse.personUebernehmen(reise.id, p.id)) }, `+ ${p.name}`),
            ),
          ),
        )
      : null,

    h('h2', {}, 'Ich bin'),
    ichBinAuswahl,
    h('p', { class: 'leise' }, 'Dann zeigt die Ausgabenliste deinen eigenen Saldo.'),

    h('h2', {}, 'Reisen'),
    h(
      'ul',
      { class: 'liste', id: 'reisen' },
      kasse.reisen().map((r) =>
        h(
          'li',
          {},
          h(
            'button',
            {
              type: 'button',
              class: 'zeilenknopf',
              'aria-current': r.id === reise.id ? 'true' : false,
              onclick: () =>
                ausfuehren(fehler, async () => {
                  await kasse.reiseWaehlen(r.id);
                  kontext.gehe('ausgaben');
                }),
            },
            h('span', {}, r.name),
            h('span', { class: 'leise' }, r.id === reise.id ? 'aktuell' : r.basiswaehrung),
          ),
        ),
      ),
    ),
    h('button', { type: 'button', id: 'neue-reise', class: 'abstand', onclick: () => kontext.gehe('reise-neu') }, '+ Neue Reise'),
  );
}
