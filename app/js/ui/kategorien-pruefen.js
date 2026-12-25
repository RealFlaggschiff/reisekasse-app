// @ts-check
/**
 * Ansicht „Kategorien prüfen“ (7c, Variante A): eine Liste mit allem, was noch niemand geprüft hat.
 * Jede Wahl wird sofort gespeichert; geprüfte Zeilen bleiben bis zum Verlassen stehen, damit man sich korrigieren kann.
 */
import { heute, tagAnzeigen } from '../datum.js';
import { betragAnzeigen } from '../geld.js';
import { kategorie } from '../kategorien.js';
import { ausfuehren, ausgabenAnzahl, kategorieChips } from './bausteine.js';
import { h } from './dom.js';
import { reiseKopf } from './kopf.js';

/**
 * @param {import('./app.js').Kontext} kontext
 * @returns {import('./app.js').Seite}
 */
export function kategorienPruefenAnsicht(kontext) {
  const { kasse } = kontext;
  const reise = kasse.aktiveReise();
  if (!reise) return { inhalt: h('div') };
  const heuteTag = heute(kontext.jetzt());
  const fehler = h('p', { class: 'fehler', role: 'alert' });
  const kopf = reiseKopf(kontext, reise, { ziel: 'auswertung', text: 'Zurück zur Auswertung' });
  const ueberschrift = h('h1', {}, 'Kategorien prüfen');

  const zeilen = kasse.kategorienOffen(reise.id).map((gruppe) => {
    let gewaehlt = gruppe.kategorie;
    let geprueft = false;
    const titel = gruppe.beschreibung || 'Ohne Beschreibung';
    const wahl = h('button', { type: 'button', class: 'link kategorie-wahl', 'aria-expanded': 'false', onclick: () => chipsZeigen(chips.hidden === true) });
    const stimmt = h('button', { type: 'button', class: 'kategorie-stimmt', onclick: () => festlegen(gewaehlt) }, '✓');
    const chips = h('div', { class: 'chips kategorien', role: 'group', 'aria-label': `Kategorie für ${titel}`, hidden: true });

    /** @param {boolean} offen */
    function chipsZeigen(offen) {
      chips.hidden = !offen;
      wahl.setAttribute('aria-expanded', String(offen));
      if (offen) chips.replaceChildren(...kategorieChips(gewaehlt, (id) => void festlegen(id)));
    }
    /** @param {string} id */
    function festlegen(id) {
      return ausfuehren(fehler, async () => {
        await kasse.kategorienFestlegen(reise?.id ?? '', [{ ids: gruppe.ids, kategorie: id }]);
        uebernehmen(id);
        if (!chips.hidden) {
          chipsZeigen(false);
          wahl.focus();
        }
        knopfZeichnen();
      });
    }
    /** @param {string} id */
    function uebernehmen(id) {
      gewaehlt = id;
      geprueft = true;
      zeichnen();
    }
    function zeichnen() {
      const k = kategorie(gewaehlt);
      wahl.textContent = `${k.symbol} ${k.name}`;
      wahl.setAttribute('aria-label', `${titel}: ${k.name}, ändern`);
      stimmt.setAttribute('aria-pressed', String(geprueft));
      stimmt.setAttribute('aria-label', `${titel}: ${k.name} stimmt`);
    }
    zeichnen();

    const unter = gruppe.beschreibung ? ausgabenAnzahl(gruppe.ids.length) : tagAnzeigen(gruppe.datum, heuteTag);
    const element = h(
      'li',
      { class: 'pruef-zeile' },
      h('span', { class: 'pruef-text' }, h('strong', {}, titel), h('span', { class: 'leise' }, `${unter} · ${betragAnzeigen(gruppe.summe, reise.basiswaehrung)}`)),
      wahl,
      stimmt,
      chips,
    );
    return { gruppe, element, uebernehmen, istGeprueft: () => geprueft, gewaehlt: () => gewaehlt };
  });

  if (zeilen.length === 0) {
    return { kopf, inhalt: h('div', { class: 'inhalt' }, ueberschrift, h('p', { class: 'leise leer', id: 'nichts-offen' }, 'Alle Kategorien sind geprüft.')) };
  }

  const rest = h('button', {
    type: 'button',
    class: 'haupt',
    id: 'rest-stimmt',
    onclick: () =>
      ausfuehren(fehler, async () => {
        const offen = zeilen.filter((z) => !z.istGeprueft());
        if (offen.length === 0) {
          kontext.gehe('auswertung');
          return;
        }
        await kasse.kategorienFestlegen(
          reise.id,
          offen.map((z) => ({ ids: z.gruppe.ids, kategorie: z.gewaehlt() })),
        );
        for (const z of offen) z.uebernehmen(z.gewaehlt());
        knopfZeichnen();
      }),
  });
  function knopfZeichnen() {
    rest.textContent = zeilen.every((z) => z.istGeprueft()) ? 'Fertig' : 'Rest stimmt so';
  }
  knopfZeichnen();

  /** @param {string} id @param {string} titel @param {boolean} erkannt */
  const abschnitt = (id, titel, erkannt) => {
    const elemente = zeilen.filter((z) => z.gruppe.erkannt === erkannt).map((z) => z.element);
    return elemente.length > 0 ? [h('h2', {}, titel), h('ul', { class: 'liste', id }, elemente)] : [];
  };
  const inhalt = h(
    'div',
    // Geprüfte Zeilen bleiben bis zum Verlassen stehen, auch wenn der Abgleich Neues bringt.
    { class: 'inhalt', 'data-bleibt': '' },
    ueberschrift,
    h('p', { class: 'leise' }, '✓ bestätigt, Antippen der Kategorie ändert sie. Gleiche Beschreibungen gelten gemeinsam.'),
    ...abschnitt('nicht-erkannt', 'Nicht erkannt', false),
    ...abschnitt('automatisch', 'Automatisch gewählt', true),
    h('div', { class: 'abstand' }, rest),
    fehler,
  );
  return { kopf, inhalt };
}
