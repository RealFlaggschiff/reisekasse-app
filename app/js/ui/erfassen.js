// @ts-check
/**
 * Ansicht „Ausgabe erfassen“ und „bearbeiten“, auch für Zahlungen.
 * Ziel: Betrag, Beschreibung, Speichern – alles andere ist sinnvoll vorbelegt (R9).
 */
import { anteileBerechnen } from '../berechnung.js';
import { betragAlsEingabe, betragAnzeigen, betragLesen, GeldFehler } from '../geld.js';
import { KassenFehler } from '../kasse.js';
import { ausfuehren } from './bausteine.js';
import { h } from './dom.js';

/**
 * @param {import('./app.js').Kontext} kontext
 * @param {string} parameter ID der Buchung beim Bearbeiten, sonst leer.
 * @returns {HTMLElement}
 */
export function erfassenAnsicht(kontext, parameter) {
  const { kasse } = kontext;
  const reise = kasse.aktiveReise();
  if (!reise) return h('div');
  const personen = kasse.personenDerReise(reise);
  const code = reise.basiswaehrung;
  const fehler = h('p', { class: 'fehler', role: 'alert', id: 'fehler' });

  /** @type {import('../eintraege.js').Buchung | undefined} */
  let vorhanden;
  if (parameter) {
    try {
      vorhanden = kasse.buchung(parameter);
    } catch (f) {
      if (!(f instanceof KassenFehler)) throw f;
      return h('div', { class: 'inhalt' }, h('h1', {}, 'Ausgabe'), h('p', { class: 'fehler' }, f.message));
    }
  }
  const vorbelegung = kasse.vorbelegung(reise.id, kontext.jetzt());
  const art = vorhanden?.art ?? 'ausgabe';
  let bezahltVon = vorhanden?.bezahltVon ?? vorbelegung.bezahltVon;
  /** @type {Set<string>} */
  const fuer = new Set(vorhanden?.fuerPersonen ?? vorbelegung.fuerPersonen);

  const betrag = h('input', {
    id: 'betrag',
    class: 'betrag',
    type: 'text',
    inputMode: 'decimal',
    autocomplete: 'off',
    placeholder: betragAlsEingabe(0, code),
    value: vorhanden ? betragAlsEingabe(vorhanden.betrag, code) : '',
    'aria-label': `Betrag in ${code}`,
    oninput: () => vorschauZeichnen(),
  });
  const beschreibung = h('input', {
    id: 'beschreibung',
    type: 'text',
    maxLength: 100,
    autocomplete: 'off',
    enterKeyHint: 'done',
    placeholder: art === 'zahlung' ? 'Ausgleich' : 'Abendessen',
    value: vorhanden?.beschreibung ?? '',
  });
  const datum = h('input', { id: 'datum', type: 'date', value: vorhanden?.datum ?? vorbelegung.datum, required: true });
  const zahlerChips = h('div', { class: 'chips', id: 'bezahlt-von', role: 'group', 'aria-label': art === 'zahlung' ? 'Von' : 'Bezahlt von' });
  const fuerChips = h('div', { class: 'chips', id: 'fuer', role: 'group', 'aria-label': art === 'zahlung' ? 'An' : 'Für wen' });
  const vorschau = h('p', { class: 'leise', id: 'vorschau', 'aria-live': 'polite' });

  function chipsZeichnen() {
    zahlerChips.replaceChildren(
      ...personen.map((p) =>
        h(
          'button',
          {
            type: 'button',
            class: 'chip',
            'aria-pressed': String(p.id === bezahltVon),
            onclick: () => {
              bezahltVon = p.id;
              chipsZeichnen();
            },
          },
          p.name,
        ),
      ),
    );
    fuerChips.replaceChildren(
      ...personen.map((p) =>
        h(
          'button',
          {
            type: 'button',
            class: 'chip',
            'aria-pressed': String(fuer.has(p.id)),
            onclick: () => {
              if (art === 'zahlung') fuer.clear();
              if (fuer.has(p.id)) fuer.delete(p.id);
              else fuer.add(p.id);
              chipsZeichnen();
            },
          },
          p.name,
        ),
      ),
    );
    vorschauZeichnen();
  }

  /** Zeigt, wie viel jede ausgewählte Person trägt (Live-Vorschau). */
  function vorschauZeichnen() {
    vorschau.textContent = '';
    if (art === 'zahlung' || fuer.size === 0) return;
    let cent;
    try {
      cent = betragLesen(betrag.value, code);
    } catch (f) {
      if (f instanceof GeldFehler) return;
      throw f;
    }
    if (cent <= 0) return;
    const anteile = anteileBerechnen(cent, [...fuer], reise?.personenIds ?? []);
    const werte = [...anteile.values()];
    const kleinster = Math.min(...werte);
    const mehr = [...anteile].filter(([, w]) => w > kleinster).map(([id]) => kasse.personen.get(id)?.name ?? '');
    const teile = [fuer.size === 1 ? `Trägt allein ${betragAnzeigen(cent, code)}` : `Je Person ${betragAnzeigen(kleinster, code)}`];
    if (mehr.length > 0) teile.push(`(${mehr.join(', ')} ${betragAnzeigen(kleinster + 1, code)})`);
    vorschau.textContent = teile.join(' ');
  }

  /** @param {boolean} alle */
  const alleOderKeiner = (alle) => {
    fuer.clear();
    if (alle) for (const p of personen) fuer.add(p.id);
    chipsZeichnen();
  };

  let loeschenBestaetigen = false;
  const loeschen = vorhanden
    ? h(
        'button',
        {
          type: 'button',
          class: 'gefahr',
          id: 'loeschen',
          onclick: (/** @type {MouseEvent} */ e) => {
            const knopf = /** @type {HTMLButtonElement} */ (e.currentTarget);
            if (!loeschenBestaetigen) {
              loeschenBestaetigen = true;
              knopf.textContent = 'Wirklich löschen?';
              setTimeout(() => {
                loeschenBestaetigen = false;
                knopf.textContent = 'Löschen';
              }, 4000);
              return;
            }
            void ausfuehren(fehler, async () => {
              if (!vorhanden) return;
              await kasse.buchungLoeschen(vorhanden.id);
              kontext.melde(art === 'zahlung' ? 'Zahlung gelöscht.' : 'Ausgabe gelöscht.');
              kontext.gehe('ausgaben', { ersetzen: true });
            });
          },
        },
        'Löschen',
      )
    : null;

  const titel = vorhanden ? (art === 'zahlung' ? 'Zahlung bearbeiten' : 'Ausgabe bearbeiten') : 'Neue Ausgabe';
  const formular = h(
    'form',
    {
      class: 'inhalt',
      novalidate: true,
      onsubmit: (/** @type {SubmitEvent} */ e) => {
        e.preventDefault();
        void ausfuehren(fehler, async () => {
          let cent;
          try {
            cent = betragLesen(betrag.value, code);
          } catch (f) {
            if (f instanceof GeldFehler) {
              fehler.textContent = f.message;
              betrag.focus();
              return;
            }
            throw f;
          }
          await kasse.buchungSpeichern(
            { reiseId: reise.id, art, datum: datum.value, beschreibung: beschreibung.value, betrag: cent, bezahltVon, fuerPersonen: [...fuer] },
            vorhanden?.id,
          );
          kontext.melde('Gespeichert.');
          kontext.gehe('ausgaben', { ersetzen: true });
        });
      },
    },
    h('div', { class: 'kopf' }, h('h1', {}, titel), h('button', { type: 'button', class: 'link', onclick: () => history.back() }, 'Abbrechen')),
    h('div', { class: 'zeile' }, betrag, h('span', { class: 'fest waehrung' }, code)),
    vorschau,
    h('label', { for: 'beschreibung' }, art === 'zahlung' ? 'Notiz (optional)' : 'Wofür?'),
    beschreibung,
    h('label', {}, art === 'zahlung' ? 'Von' : 'Bezahlt von'),
    zahlerChips,
    h(
      'div',
      { class: 'kopf' },
      h('label', {}, art === 'zahlung' ? 'An' : 'Für wen'),
      art === 'zahlung'
        ? null
        : h(
            'span',
            {},
            h('button', { type: 'button', class: 'link', id: 'fuer-alle', onclick: () => alleOderKeiner(true) }, 'alle'),
            h('button', { type: 'button', class: 'link', id: 'fuer-keiner', onclick: () => alleOderKeiner(false) }, 'keiner'),
          ),
    ),
    fuerChips,
    h('label', { for: 'datum' }, 'Datum'),
    datum,
    fehler,
    h(
      'div',
      { class: 'unten-fest' },
      h('button', { type: 'submit', class: 'haupt', id: 'speichern' }, 'Speichern'),
      loeschen ? h('div', { class: 'abstand' }, loeschen) : null,
    ),
  );

  chipsZeichnen();
  if (!vorhanden) queueMicrotask(() => betrag.focus());
  return formular;
}
