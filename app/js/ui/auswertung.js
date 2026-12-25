// @ts-check
/**
 * Ansicht „Auswertung“ (5c): Kennzahlen, Ausgaben nach Kategorien, Verbrauch je Person, Ausgaben je Tag und Export für Excel (10a).
 * Balken sind einfache Flächen, ohne Bibliothek.
 */
import { heute, tagAnzeigen, tagKurz } from '../datum.js';
import { betragAnzeigen } from '../geld.js';
import { kategorie } from '../kategorien.js';
import { tabelleErstellen } from '../tabelle.js';
import { ausfuehren } from './bausteine.js';
import { h } from './dom.js';
import { reiseKopf } from './kopf.js';
import { dateiWeitergeben } from './teilen.js';

/**
 * @param {import('./app.js').Kontext} kontext
 * @returns {import('./app.js').Seite}
 */
export function auswertungAnsicht(kontext) {
  const { kasse } = kontext;
  const reise = kasse.aktiveReise();
  if (!reise) return { inhalt: h('div') };
  const code = reise.basiswaehrung;
  const geld = (/** @type {number} */ betrag) => betragAnzeigen(betrag, code);
  const a = kasse.auswertung(reise.id);

  if (a.anzahl === 0) {
    const leer = h(
      'div',
      { class: 'inhalt' },
      h('h1', {}, 'Auswertung'),
      h('p', { class: 'leise leer', id: 'auswertung-leer' }, 'Noch keine Ausgaben. Sobald welche erfasst sind, steht hier, wofür wie viel ausgegeben wurde.'),
    );
    return { kopf: reiseKopf(kontext, reise), inhalt: leer };
  }

  const personenAnzahl = reise.personenIds.length;
  const kennzahlen = h(
    'div',
    { class: 'karte kennzahlen', id: 'auswertung-kennzahlen' },
    kennzahl('Gesamt', 'auswertung-gesamt', geld(a.summe), 'gross'),
    kennzahl('pro Tag', 'auswertung-pro-tag', geld(a.proTag)),
    kennzahl('pro Person', 'auswertung-pro-person', geld(a.proPerson)),
  );
  const spanne = h(
    'p',
    { class: 'leise', id: 'auswertung-spanne' },
    `${a.tageAnzahl === 1 ? '1 Tag' : `${a.tageAnzahl} Tage`} · ${personenAnzahl === 1 ? '1 Person' : `${personenAnzahl} Personen`}`,
  );

  const heuteTag = heute(kontext.jetzt());
  const ausgaben = kasse.buchungenDerReise(reise.id).filter((b) => b.art === 'ausgabe');
  const zuPruefen = kasse.kategorienOffen(reise.id).reduce((summe, k) => summe + k.ids.length, 0);
  const groesste = a.kategorien[0]?.summe ?? 1;
  const kategorien = h(
    'ul',
    { class: 'liste', id: 'auswertung-kategorien' },
    a.kategorien.map((k) => {
      const { symbol, name } = kategorie(k.id);
      const liste = h(
        'ul',
        { class: 'kategorie-ausgaben', hidden: true },
        ausgaben
          .filter((b) => kategorie(b.kategorie).id === k.id)
          .map((b) =>
            h(
              'li',
              {},
              h(
                'button',
                { type: 'button', class: 'zeilenknopf', onclick: () => kontext.gehe(`bearbeiten/${b.id}`) },
                h('span', {}, b.beschreibung || 'Ohne Beschreibung', h('span', { class: 'leise' }, ` · ${tagAnzeigen(b.datum, heuteTag)}`)),
                h('span', { class: 'betrag-spalte' }, geld(b.betragBasis)),
              ),
            ),
          ),
      );
      const knopf = h(
        'button',
        {
          type: 'button',
          class: 'kategorie-zeile',
          'aria-expanded': 'false',
          onclick: () => {
            liste.hidden = !liste.hidden;
            knopf.setAttribute('aria-expanded', String(!liste.hidden));
          },
        },
        h(
          'span',
          { class: 'kategorie-kopf' },
          h('span', {}, `${symbol} ${name}`),
          h('span', {}, geld(k.summe), ' ', h('span', { class: 'leise prozent' }, `${k.prozent} %`)),
        ),
        h('span', { class: 'balken-spur', 'aria-hidden': 'true' }, mitMass(h('span', { class: 'balken' }), 'width', anteil(k.summe, groesste))),
      );
      return h('li', {}, knopf, liste);
    }),
  );

  const name = (/** @type {string} */ id) => kasse.personen.get(id)?.name ?? '?';
  const personen = h(
    'ul',
    { class: 'liste', id: 'auswertung-personen' },
    a.personen.map((p) =>
      h(
        'li',
        { class: 'person-verbrauch' },
        h('span', { class: 'kategorie-kopf' }, h('span', {}, name(p.personId)), h('span', {}, geld(p.summe))),
        p.kategorien.length > 0
          ? h(
              'span',
              { class: 'leise' },
              p.kategorien
                .slice(0, 3)
                .map((k) => `${kategorie(k.id).symbol} ${geld(k.summe)}`)
                .join(' · '),
            )
          : null,
      ),
    ),
  );

  const hoechster = Math.max(...a.tage.map((t) => t.summe), 1);
  const ersterTag = a.tage[0];
  const letzterTag = a.tage[a.tage.length - 1];
  // Alle Säulen passen ohne Scrollen nebeneinander; bei vielen Tagen werden die Lücken schmaler (4j, Variante A).
  const dichte = a.tage.length > 90 ? ' lueckenlos' : a.tage.length > 31 ? ' eng' : '';
  const tage = h(
    'div',
    { class: `tage${dichte}`, id: 'auswertung-tage' },
    a.tage.map((t) =>
      mitMass(
        h('span', {
          class: `saeule${t.summe === 0 ? ' leer' : ''}`,
          role: 'img',
          title: `${tagKurz(t.datum)}: ${geld(t.summe)}`,
          'aria-label': `${tagKurz(t.datum)}: ${geld(t.summe)}`,
        }),
        'height',
        t.summe === 0 ? 0 : Math.max(anteil(t.summe, hoechster), 3),
      ),
    ),
  );
  const achse = h(
    'p',
    { class: 'leise achse', id: 'auswertung-achse' },
    h('span', {}, ersterTag ? tagOhneJahr(ersterTag.datum) : ''),
    h('span', {}, letzterTag && letzterTag !== ersterTag ? tagOhneJahr(letzterTag.datum) : ''),
  );

  const inhalt = h(
    'div',
    { class: 'inhalt' },
    h('h1', {}, 'Auswertung'),
    kennzahlen,
    spanne,
    h(
      'div',
      { class: 'kopf' },
      h('h2', {}, 'Nach Kategorien'),
      zuPruefen > 0
        ? h('button', { type: 'button', class: 'link', id: 'kategorien-pruefen', 'aria-label': `${zuPruefen} Kategorien prüfen`, onclick: () => kontext.gehe('kategorien') }, `${zuPruefen} prüfen ›`)
        : null,
    ),
    h('p', { class: 'leise' }, 'Zum Anzeigen der Ausgaben auf eine Kategorie tippen.'),
    kategorien,
    h('h2', {}, 'Je Person'),
    h('p', { class: 'leise' }, 'Was jede Person verbraucht hat, egal wer bezahlt hat.'),
    personen,
    // Bei nur einem Tag sagt eine einzelne Säule nichts.
    ...(a.tage.length > 1 ? [h('h2', {}, 'Je Tag'), tage, achse] : []),
    exportBereich(kasse, reise),
  );
  return { kopf: reiseKopf(kontext, reise), inhalt };
}

/**
 * Speichert die Ausgaben der Reise als Tabelle, über den Teilen-Dialog oder als Download.
 * @param {import('../kasse.js').Kasse} kasse
 * @param {import('../eintraege.js').Reise} reise
 */
function exportBereich(kasse, reise) {
  const status = h('p', { class: 'leise', role: 'status', id: 'export-status' });
  const fehler = h('p', { class: 'fehler', role: 'alert' });
  const speichern = () =>
    ausfuehren(fehler, async () => {
      status.textContent = '';
      const { dateiname, text } = tabelleErstellen(kasse, reise.id);
      const ergebnis = await dateiWeitergeben(new File([text], dateiname, { type: 'text/csv' }));
      if (ergebnis === 'geteilt') status.textContent = 'Tabelle weitergegeben.';
      if (ergebnis === 'gespeichert') status.textContent = `Tabelle als Download gespeichert: ${dateiname}`;
    });
  return h(
    'div',
    { class: 'export', id: 'export' },
    h('h2', {}, 'Export für Excel'),
    h('p', { class: 'leise' }, `Alle Ausgaben von „${reise.name}“ als Tabelle (CSV). Die Datei ist nicht verschlüsselt: Wer sie bekommt, kann sie lesen.`),
    h('button', { type: 'button', id: 'export-speichern', onclick: speichern }, 'Tabelle speichern'),
    status,
    fehler,
  );
}

/**
 * @param {string} titel
 * @param {string} id
 * @param {string} wert
 * @param {string} [klasse]
 */
function kennzahl(titel, id, wert, klasse = '') {
  return h('div', { class: 'kennzahl' }, h('div', { class: 'leise' }, titel), h('div', { class: `wert ${klasse}`, id }, wert));
}

/**
 * Anteil in Prozent für die Breite oder Höhe eines Balkens, auf vier Stellen.
 * @param {number} wert
 * @param {number} hoechster
 */
function anteil(wert, hoechster) {
  return Number(((wert / hoechster) * 100).toFixed(4));
}

/**
 * Setzt Breite oder Höhe in Prozent über das CSSOM; ein style-Attribut im HTML erlaubt die CSP nicht.
 * @param {HTMLElement} element
 * @param {'width' | 'height'} mass
 * @param {number} prozent
 */
function mitMass(element, mass, prozent) {
  element.style[mass] = `${prozent}%`;
  return element;
}

/**
 * „18.12.“ aus „2026-12-18“.
 * @param {string} tag
 */
function tagOhneJahr(tag) {
  return tagKurz(tag).slice(0, 6);
}
