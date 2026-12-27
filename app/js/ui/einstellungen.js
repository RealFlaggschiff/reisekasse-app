// @ts-check
/**
 * Ansicht „Einstellungen“ einer Reise (10i): oben die Karte zum Abschließen und Wieder öffnen, dann der Name und „Ich bin“ direkt zum
 * Ändern. Was mehr als ein Feld braucht, steht darunter als Zeile mit eigener Seite, z. B. `#einstellungen/personen`.
 * Was für alle Reisen gilt, steht in `app-einstellungen.js`.
 */
import { GeldFehler, kursAnzeigen, kursLesen, waehrungsName } from '../geld.js';
import { KassenFehler, KONTO_NAME } from '../kasse.js';
import { abschlussKarte, aufzaehlung, ausfuehren, statusKarte } from './bausteine.js';
import { h } from './dom.js';
import { kontoBereich } from './konto.js';
import { reiseKopf } from './kopf.js';
import { waehrungsWahl } from './waehrungswahl.js';

/** @typedef {(aktion: () => Promise<void>) => Promise<void>} Aendern Führt eine Änderung aus und zeichnet die Seite neu. */

/**
 * Ein Thema der Einstellungen mit eigener Seite.
 * @typedef {object} Thema
 * @property {string} ziel Teil der Adresse hinter `einstellungen/`.
 * @property {string} titel
 * @property {(kasse: import('../kasse.js').Kasse, reise: import('../eintraege.js').Reise) => string} wert Aktueller Wert für die Liste.
 * @property {(kontext: import('./app.js').Kontext, reise: import('../eintraege.js').Reise, aendern: Aendern) => (HTMLElement | null)[]} bauen
 * @property {number} [abPersonen] Erst ab so vielen Personen sinnvoll.
 */

/** @type {readonly Thema[]} In der Reihenfolge der Liste. */
const THEMEN = [
  { ziel: 'personen', titel: 'Personen', wert: (kasse, reise) => kasse.personenDerReise(reise).map((p) => p.name).join(', '), bauen: personenSeite },
  { ziel: 'konto', titel: KONTO_NAME, abPersonen: 2, wert: kontoWert, bauen: (kontext, reise, aendern) => [kontoBereich(kontext, reise, aendern)] },
  { ziel: 'waehrungen', titel: 'Währungen', wert: waehrungenWert, bauen: waehrungenSeite },
];

/**
 * @param {import('./app.js').Kontext} kontext
 * @param {string} ziel Thema, dessen Seite gezeigt wird; ohne oder unbekannt die Liste.
 * @returns {import('./app.js').Seite}
 */
export function einstellungenAnsicht(kontext, ziel) {
  const { kasse } = kontext;
  const reise = kasse.aktiveReise();
  if (!reise) return { inhalt: h('div') };
  const fehler = h('p', { class: 'fehler', role: 'alert' });

  /** @param {() => Promise<void>} aktion */
  const aendern = (aktion) =>
    ausfuehren(fehler, async () => {
      await aktion();
      kontext.neuZeichnen();
    });

  const themen = THEMEN.filter((t) => reise.personenIds.length >= (t.abPersonen ?? 0));
  const thema = themen.find((t) => t.ziel === ziel);
  if (!thema) {
    const liste = h(
      'ul',
      { class: 'liste', id: 'einstellungen-liste' },
      themen.map((t) =>
        h(
          'li',
          {},
          h(
            'button',
            { type: 'button', class: 'zeilenknopf mehr', onclick: () => kontext.gehe(`einstellungen/${t.ziel}`) },
            h('span', {}, t.titel),
            h('span', { class: 'betrag-spalte' }, h('span', { class: 'leise' }, t.wert(kasse, reise))),
          ),
        ),
      ),
    );
    const inhalt = h('div', { class: 'inhalt' }, h('h1', {}, 'Einstellungen'), statusKarte(kontext, reise), direkteFelder(kontext, reise, aendern), fehler, liste);
    return { kopf: reiseKopf(kontext, reise), inhalt };
  }

  const gesperrt = Boolean(reise.abgeschlossen);
  const inhalt = h(
    'div',
    { class: 'inhalt' },
    h('h1', {}, thema.titel),
    fehler,
    gesperrt ? abschlussKarte(kontext, reise) : null,
    h('fieldset', { class: 'bereich', disabled: gesperrt }, thema.bauen(kontext, reise, aendern)),
  );
  return { kopf: reiseKopf(kontext, reise, { ziel: 'einstellungen', text: 'Zurück zu den Einstellungen' }), inhalt };
}

/**
 * Inhaber, solange das gemeinsame Konto eingeschaltet ist.
 * @param {import('../kasse.js').Kasse} kasse
 * @param {import('../eintraege.js').Reise} reise
 */
function kontoWert(kasse, reise) {
  const konto = kasse.konto(reise.id);
  if (!konto?.ein) return 'Aus';
  return aufzaehlung(kasse.personenDerReise(reise).filter((p) => konto.inhaber.includes(p.id)).map((p) => p.name));
}

/**
 * Basiswährung und dahinter die weiteren Währungen.
 * @param {import('../kasse.js').Kasse} kasse
 * @param {import('../eintraege.js').Reise} reise
 */
function waehrungenWert(kasse, reise) {
  return [reise.basiswaehrung, ...kasse.reiseWaehrungen(reise.id).map((w) => w.code)].join(', ');
}

/**
 * Name der Reise und „Ich bin“. Nach dem Abschließen bleibt „Ich bin“ änderbar, denn es gehört zum Handy statt zur Reise.
 * @type {Thema['bauen']}
 */
function direkteFelder({ kasse }, reise, aendern) {
  const name = h('input', {
    id: 'reise-name',
    type: 'text',
    value: reise.name,
    autocomplete: 'off',
    disabled: Boolean(reise.abgeschlossen),
    onchange: () => aendern(() => kasse.reiseAendern(reise.id, { name: name.value })),
  });
  const ichBin = kasse.ichBin(reise.id);
  const ichBinWahl = h(
    'select',
    {
      id: 'ich-bin',
      onchange: () => aendern(() => kasse.ichBinSetzen(reise.id, ichBinWahl.value === '' ? null : ichBinWahl.value)),
    },
    h('option', { value: '', selected: !ichBin }, 'Nicht festgelegt'),
    kasse.personenDerReise(reise).map((p) => h('option', { value: p.id, selected: ichBin?.id === p.id }, p.name)),
  );
  return [h('label', { for: 'reise-name' }, 'Name der Reise'), name, h('label', { for: 'ich-bin' }, 'Ich bin'), ichBinWahl];
}

/** @type {Thema['bauen']} */
function waehrungenSeite({ kasse }, reise, aendern) {
  const hatBuchungen = kasse.buchungenDerReise(reise.id).length > 0;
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

  return [
    h('h2', {}, 'Basiswährung'),
    h('p', { class: 'leise' }, `Darin wird abgerechnet.${hatBuchungen ? ' Sie lässt sich nur ändern, solange die Reise keine Ausgaben hat.' : ''}`),
    waehrung.knopf,
    waehrung.bereich,
    h('h2', {}, 'Weitere Währungen'),
    h('p', { class: 'leise' }, 'Ohne festen Kurs gilt der Tageskurs zum Datum der Ausgabe. Ein fester Kurs passt z. B. für Bargeld, das einmal getauscht wurde.'),
    waehrungsListe,
    h('div', { class: 'abstand' }, neueWaehrung.knopf, neueWaehrung.bereich),
  ];
}

/** @type {Thema['bauen']} */
function personenSeite({ kasse }, reise, aendern) {
  const personen = kasse.personenDerReise(reise);
  const neuePerson = h('input', { id: 'person-name', type: 'text', autocomplete: 'off', placeholder: 'Name' });
  const fruehere = kasse.personenAusFrueherenReisen(reise);
  return [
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
  ];
}
