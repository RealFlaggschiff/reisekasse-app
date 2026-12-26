// @ts-check
/**
 * Ansicht „Neue Reise“: Name, Basiswährung und Personen. Beim ersten Start die einzige Ansicht.
 */
import { waehrungsName } from '../geld.js';
import { abgleichBereich } from './abgleich.js';
import { ausfuehren } from './bausteine.js';
import { h } from './dom.js';
import { kopfleiste, zurueckImVerlauf } from './kopf.js';
import { sicherungsBereich } from './sicherung.js';
import { waehrungsWahl } from './waehrungswahl.js';

/**
 * @param {import('./app.js').Kontext} kontext
 * @returns {import('./app.js').Seite}
 */
export function reiseNeuAnsicht(kontext) {
  const { kasse } = kontext;
  const ersteReise = kasse.reisen().length === 0;
  const vorlage = kasse.aktiveReise();

  /** Ausgewählte Personen: neue mit Namen, vorhandene dazu mit ID. @type {({ name: string } | { id: string, name: string })[]} */
  const auswahl = [];
  const fruehere = [...kasse.personen.values()]
    .filter((p) => !p.deleted && kasse.reisen().some((r) => r.personenIds.includes(p.id)))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));

  const name = h('input', { id: 'reise-name', type: 'text', autocomplete: 'off', enterKeyHint: 'next', placeholder: 'Thailand 2027' });
  const waehrung = waehrungsWahl({
    id: 'reise-waehrung',
    gewaehlt: vorlage?.basiswaehrung ?? 'EUR',
    beschriftung: (code) => `${code} – ${waehrungsName(code)}`,
  });
  const neuePerson = h('input', { id: 'person-name', type: 'text', autocomplete: 'off', enterKeyHint: 'done', placeholder: 'Anna' });
  const gewaehlteListe = h('div', { class: 'chips', id: 'personen-auswahl' });
  const fruehereListe = h('div', { class: 'chips', id: 'fruehere-personen' });
  const fehler = h('p', { class: 'fehler', role: 'alert' });

  /** @param {{ name: string } | { id: string, name: string }} angabe */
  function anzeigename(angabe) {
    return ('id' in angabe ? kasse.personen.get(angabe.id)?.name : undefined) ?? angabe.name;
  }

  function zeichnePersonen() {
    gewaehlteListe.replaceChildren(
      ...auswahl.map((angabe, i) =>
        h(
          'button',
          {
            type: 'button',
            class: 'chip',
            'aria-pressed': 'true',
            'aria-label': `${anzeigename(angabe)} entfernen`,
            onclick: () => {
              auswahl.splice(i, 1);
              zeichnePersonen();
            },
          },
          `${anzeigename(angabe)} ×`,
        ),
      ),
    );
    const offen = fruehere.filter((p) => !auswahl.some((a) => 'id' in a && a.id === p.id));
    fruehereListe.replaceChildren(
      ...offen.map((p) =>
        h(
          'button',
          {
            type: 'button',
            class: 'chip',
            'aria-pressed': 'false',
            onclick: () => {
              auswahl.push({ id: p.id, name: p.name });
              zeichnePersonen();
            },
          },
          `+ ${p.name}`,
        ),
      ),
    );
    fruehereBereich.hidden = offen.length === 0;
  }

  function personAufnehmen() {
    const text = neuePerson.value.trim();
    if (text === '') return;
    auswahl.push({ name: text });
    neuePerson.value = '';
    zeichnePersonen();
    neuePerson.focus();
  }

  const fruehereBereich = h('div', {}, h('p', { class: 'leise' }, 'Aus früheren Reisen:'), fruehereListe);

  const formular = h(
    'form',
    {
      class: 'inhalt',
      id: 'reise-formular',
      novalidate: true,
      onsubmit: (/** @type {SubmitEvent} */ e) => {
        e.preventDefault();
        if (neuePerson.value.trim() !== '') personAufnehmen();
        void ausfuehren(fehler, async () => {
          await kasse.reiseAnlegen({ name: name.value, basiswaehrung: waehrung.knopf.value, personen: auswahl });
          kontext.melde(`Reise „${name.value.trim()}“ angelegt.`);
          kontext.gehe('ausgaben');
        });
      },
    },
    ersteReise ? h('p', { class: 'leise' }, 'Lege fest, wer mitreist. Ausgaben teilt die Reisekasse gleichmäßig auf.') : null,
    h('label', { for: 'reise-name' }, 'Name der Reise'),
    name,
    h('label', { for: 'reise-waehrung' }, 'Basiswährung (darin wird abgerechnet)'),
    waehrung.knopf,
    waehrung.bereich,
    h('label', { for: 'person-name' }, 'Wer reist mit?'),
    h(
      'div',
      { class: 'zeile' },
      neuePerson,
      h('button', { type: 'button', class: 'fest', id: 'person-hinzufuegen', onclick: personAufnehmen }, 'Hinzufügen'),
    ),
    h('div', { class: 'abstand' }, gewaehlteListe),
    fruehereBereich,
    fehler,
    ersteReise ? h('div', { class: 'abstand' }, sicherungsBereich(kontext, { speichern: false })) : null,
    ersteReise
      ? h(
          'div',
          { class: 'abstand' },
          kontext.abgleich.zustand().eingerichtet
            ? [h('h2', {}, 'Abgleich'), abgleichBereich(kontext)]
            : [
                h('p', { class: 'leise' }, 'Schon Reisen auf einem anderen Handy? Dann hier den Abgleich einrichten.'),
                h('div', { class: 'zeile' }, h('button', { type: 'button', id: 'abgleich-einrichten', onclick: () => kontext.gehe('abgleich') }, 'Abgleich einrichten')),
              ],
        )
      : null,
  );

  neuePerson.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      personAufnehmen();
    }
  });
  zeichnePersonen();
  // Der Knopf steht außerhalb des Formulars, damit er beim Scrollen über der Leiste stehen bleibt.
  const anlegen = h('button', { type: 'submit', class: 'haupt', id: 'reise-anlegen' }, 'Reise anlegen');
  anlegen.setAttribute('form', formular.id);
  return {
    kopf: ersteReise ? kopfleiste({ titel: 'Erste Reise anlegen' }) : kopfleiste({ titel: 'Neue Reise', zurueck: zurueckImVerlauf() }),
    inhalt: formular,
    fuss: anlegen,
  };
}
