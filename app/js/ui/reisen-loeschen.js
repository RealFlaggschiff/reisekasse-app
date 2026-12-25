// @ts-check
/**
 * Ansicht „Reisen löschen“ (10d, Variante B): Reisen antippen, unten löschen, Rückfrage. Der Papierkorb in der Reisenübersicht führt hierher.
 */
import { ausfuehren } from './bausteine.js';
import { h } from './dom.js';
import { kopfleiste } from './kopf.js';
import { reiseZeile } from './reisen.js';

/** So viele Namen nennt die Rückfrage, den Rest zählt sie. */
const HOECHSTENS_NAMEN = 3;

/**
 * @param {import('./app.js').Kontext} kontext
 * @returns {import('./app.js').Seite}
 */
export function reisenLoeschenAnsicht(kontext) {
  const { kasse } = kontext;
  /** @type {Set<string>} */
  const gewaehlt = new Set();
  const fehler = h('p', { class: 'fehler', role: 'alert' });
  const fuss = h('div', { class: 'loeschen-fuss' });
  const zurueck = () => kontext.gehe('reisen', { ersetzen: true });

  function knopfZeigen() {
    const anzahl = gewaehlt.size;
    fuss.replaceChildren(
      h(
        'button',
        { type: 'button', class: 'haupt endgueltig', id: 'reisen-loeschen', disabled: anzahl === 0, onclick: nachfragen },
        anzahl === 0 ? 'Reisen zum Löschen antippen' : anzahl === 1 ? '1 Reise löschen …' : `${anzahl} Reisen löschen …`,
      ),
    );
  }

  function nachfragen() {
    const reisen = kasse.reisen().filter((r) => gewaehlt.has(r.id));
    const [erste] = reisen;
    if (!erste) return zurueck();
    fuss.replaceChildren(
      h(
        'div',
        { class: 'karte loeschen-frage', id: 'loeschen-frage', role: 'alert' },
        h('strong', {}, reisen.length === 1 ? `„${erste.name}“ endgültig löschen?` : `${reisen.length} Reisen endgültig löschen?`),
        h('p', { class: 'leise' }, folgen(kontext, reisen)),
        h('p', { class: 'leise' }, 'Das lässt sich nicht rückgängig machen.'),
        h('button', { type: 'button', class: 'haupt endgueltig', id: 'loeschen-bestaetigen', onclick: loeschen }, 'Endgültig löschen'),
        h('button', { type: 'button', class: 'link', id: 'loeschen-doch-nicht', onclick: knopfZeigen }, 'Abbrechen'),
      ),
    );
  }

  /** @param {MouseEvent} e */
  function loeschen(e) {
    const knopf = /** @type {HTMLButtonElement} */ (e.currentTarget);
    knopf.disabled = true;
    void ausfuehren(fehler, async () => {
      // Der Abgleich kann inzwischen eine davon entfernt haben.
      const reisen = kasse.reisen().filter((r) => gewaehlt.has(r.id));
      await kasse.reisenLoeschen(reisen.map((r) => r.id));
      kontext.melde(reisen.length === 1 ? `„${reisen[0]?.name}“ gelöscht.` : `${reisen.length} Reisen gelöscht.`);
      zurueck();
    }).then(() => {
      knopf.disabled = false;
    });
  }

  const liste = h(
    'ul',
    // Der Abgleich zeichnet nicht neu, sonst wäre die Auswahl weg.
    { class: 'liste', id: 'loeschen-liste', 'data-bleibt': true },
    kasse.reisen().map((reise) => {
      const haken = h('span', { class: 'haken', 'aria-hidden': 'true' });
      return reiseZeile(
        kasse,
        reise,
        {
          role: 'checkbox',
          'aria-checked': 'false',
          onclick: (/** @type {MouseEvent} */ e) => {
            const dabei = !gewaehlt.has(reise.id);
            if (dabei) gewaehlt.add(reise.id);
            else gewaehlt.delete(reise.id);
            /** @type {HTMLElement} */ (e.currentTarget).setAttribute('aria-checked', String(dabei));
            haken.textContent = dabei ? '✓' : '';
            knopfZeigen();
          },
        },
        haken,
      );
    }),
  );
  knopfZeigen();

  const abbrechen = h('button', { type: 'button', class: 'link', id: 'loeschen-abbrechen', onclick: zurueck }, 'Abbrechen');
  return { kopf: kopfleiste({ titel: 'Reisen löschen', knopf: abbrechen }), inhalt: h('div', { class: 'inhalt' }, fehler, liste), fuss };
}

/**
 * Was die Rückfrage über die Folgen sagt.
 * @param {import('./app.js').Kontext} kontext
 * @param {import('../eintraege.js').Reise[]} reisen
 */
function folgen({ kasse, abgleich }, reisen) {
  const buchungen = reisen.flatMap((r) => kasse.buchungenDerReise(r.id));
  const ausgaben = buchungen.filter((b) => b.art === 'ausgabe').length;
  const zahlungen = buchungen.length - ausgaben;
  const inhalt = [
    ...(ausgaben > 0 ? [ausgaben === 1 ? '1 Ausgabe' : `${ausgaben} Ausgaben`] : []),
    ...(zahlungen > 0 ? [zahlungen === 1 ? '1 Zahlung' : `${zahlungen} Zahlungen`] : []),
  ].join(' und ');
  const auch = abgleich.zustand().eingerichtet ? ', auch auf den anderen Handys' : '';
  const offen = reisen.some((r) => [...kasse.abrechnung(r.id).salden.values()].some((s) => s !== 0)) ? ' Es sind noch Salden offen.' : '';
  if (reisen.length > 1) return `${namen(reisen)}${inhalt ? ` mit ${inhalt}` : ''} werden entfernt${auch}.${offen}`;
  if (!inhalt) return `Die Reise wird entfernt${auch}.`;
  return `${inhalt} ${buchungen.length === 1 ? 'wird' : 'werden'} entfernt${auch}.${offen}`;
}

/** @param {import('../eintraege.js').Reise[]} reisen */
function namen(reisen) {
  const genannt = reisen.slice(0, HOECHSTENS_NAMEN).map((r) => `„${r.name}“`);
  const rest = reisen.length - genannt.length;
  const teile = rest > 0 ? [...genannt, rest === 1 ? '1 weitere' : `${rest} weitere`] : genannt;
  return `${teile.slice(0, -1).join(', ')} und ${teile.at(-1)}`;
}
