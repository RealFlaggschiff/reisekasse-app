// @ts-check
/**
 * Ansicht „Einstellungen“: aktuelle Reise mit ihren Währungen, Personen und dem gemeinsamen Konto, ihr Abschluss, „Ich bin …“, der Abgleich, die Sicherung aller Reisen, der Import aus der alten App und die Version. Alle Reisen stehen in der Reisenübersicht.
 */
import { GeldFehler, kursAnzeigen, kursLesen, waehrungsName } from '../geld.js';
import { KassenFehler } from '../kasse.js';
import { abschliessenBereich, abschlussKarte, ausfuehren, reiseZeile } from './bausteine.js';
import { abgleichBereich } from './abgleich.js';
import { altimportBereich } from './altimport.js';
import { darstellungsBereich } from './darstellung.js';
import { h } from './dom.js';
import { kontoBereich } from './konto.js';
import { sicherungsBereich } from './sicherung.js';
import { versionsZeile } from './version.js';
import { waehrungsWahl } from './waehrungswahl.js';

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
  const waehrung = waehrungsWahl({
    id: 'reise-waehrung',
    gewaehlt: reise.basiswaehrung,
    beschriftung: (code) => `${code} – ${waehrungsName(code)}`,
    beiWahl: (code) => void aendern(() => kasse.reiseAendern(reise.id, { basiswaehrung: code })),
  });
  waehrung.knopf.disabled = hatBuchungen;

  const reiseWaehrungen = kasse.reiseWaehrungen(reise.id);
  const waehrungsListe = h(
    'ul',
    { class: 'liste', id: 'reise-waehrungen' },
    reiseWaehrungen.map((w) => {
      const kursFeld = h('input', {
        type: 'text',
        inputMode: 'decimal',
        autocomplete: 'off',
        placeholder: 'Tageskurs',
        value: w.kurs === '' ? '' : kursAnzeigen(w.kurs),
        'aria-label': `Fester Kurs für ${w.code}`,
        onchange: () =>
          aendern(async () => {
            const text = kursFeld.value.trim();
            let kurs = '';
            try {
              if (text !== '') kurs = kursLesen(text);
            } catch (f) {
              if (f instanceof GeldFehler) throw new KassenFehler(f.message);
              throw f;
            }
            await kasse.waehrungKursSetzen(reise.id, w.code, kurs);
          }),
      });
      return h(
        'li',
        { class: 'reise-waehrung' },
        h(
          'span',
          { class: 'waehrung-name' },
          h('span', { class: 'waehrung-code' }, w.code),
          h('span', { class: 'leise' }, waehrungsName(w.code)),
        ),
        h(
          'button',
          { type: 'button', class: 'fest gefahr', 'aria-label': `${w.code} entfernen`, onclick: () => aendern(() => kasse.waehrungEntfernen(reise.id, w.code)) },
          'Entfernen',
        ),
        h('label', { class: 'kurs-eingabe' }, `1 ${reise.basiswaehrung} =`, kursFeld, w.code),
      );
    }),
  );
  const neueWaehrung = waehrungsWahl({
    id: 'waehrung-neu',
    gewaehlt: '',
    beschriftung: () => '+ Währung hinzufügen …',
    ohne: [reise.basiswaehrung, ...reiseWaehrungen.map((w) => w.code)],
    beiWahl: (code) => void aendern(() => kasse.waehrungHinzufuegen(reise.id, code)),
  });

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
    reiseZeile(kontext, reise),
    h('h1', {}, 'Einstellungen'),
    fehler,

    reise.abgeschlossen ? abschlussKarte(kontext, reise) : null,

    h(
      'fieldset',
      { class: 'bereich', id: 'reise-bereich', disabled: Boolean(reise.abgeschlossen) },
      h('h2', {}, 'Reise'),
      h('label', { for: 'reise-name' }, 'Name der Reise'),
      name,
      h('label', { for: 'reise-waehrung' }, 'Basiswährung'),
      waehrung.knopf,
      waehrung.bereich,
      hatBuchungen ? h('p', { class: 'leise' }, 'Lässt sich nur ändern, solange die Reise keine Ausgaben hat.') : null,

      h('h2', {}, 'Weitere Währungen'),
      h('p', { class: 'leise' }, 'Ohne festen Kurs gilt der Tageskurs zum Datum der Ausgabe. Ein fester Kurs passt z. B. für Bargeld, das einmal getauscht wurde.'),
      waehrungsListe,
      h('div', { class: 'abstand' }, neueWaehrung.knopf, neueWaehrung.bereich),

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
      kontoBereich(kontext, reise, aendern),
    ),
    reise.abgeschlossen ? null : abschliessenBereich(kontext, reise),

    h('h2', {}, 'Ich bin'),
    ichBinAuswahl,
    h('p', { class: 'leise' }, 'Dann zeigt die Ausgabenliste deinen eigenen Saldo.'),

    h('h2', {}, 'Abgleich'),
    abgleichBereich(kontext),

    h('h2', {}, 'Darstellung'),
    darstellungsBereich(),

    h('h2', {}, 'Sicherung'),
    sicherungsBereich(kontext, { speichern: true }),
    altimportBereich(kontext),
    versionsZeile(),
  );
}
