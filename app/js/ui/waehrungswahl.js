// @ts-check
/**
 * Auswahl einer Währung (4j): ein Knopf, darunter klappen Suchfeld und Treffer auf.
 */
import { waehrungen, waehrungenSuchen, waehrungsName } from '../geld.js';
import { markiert } from './bausteine.js';
import { h } from './dom.js';

/** Mehr Treffer schieben nur den Rest der Seite weg; ein Buchstabe mehr hilft schneller. */
const HOECHSTENS = 20;

/** So viele häufige Währungen stehen ohne Suchwort da. */
const HAEUFIGE = 4;

/**
 * `knopf.value` ist immer die gewählte Währung. Der Aufrufer setzt Knopf und Bereich an ihre Stelle.
 * @param {object} angaben
 * @param {string} angaben.id ID des Knopfs; Bereich und Suchfeld heißen `<id>-suche` und `<id>-begriff`.
 * @param {string} angaben.gewaehlt Vorgewählte Währung, leer für keine.
 * @param {(code: string) => string} angaben.beschriftung Text des Knopfs zur gewählten Währung.
 * @param {string} [angaben.klasse] Klasse des Knopfs.
 * @param {string} [angaben.name] Name für Vorlesehilfen, wenn der Knopf kein eigenes Etikett hat.
 * @param {string[]} [angaben.derReise] Währungen der Reise, ohne Suchwort ganz oben.
 * @param {string[]} [angaben.ohne] Währungen, die nicht zur Wahl stehen.
 * @param {boolean} [angaben.auchFruehere] Auch jüngst abgeschaffte Währungen finden, für alte Reisen.
 * @param {(code: string) => void} [angaben.beiWahl]
 */
export function waehrungsWahl({ id, gewaehlt, beschriftung, klasse = 'auswahl', name, derReise = [], ohne = [], auchFruehere = false, beiWahl }) {
  const begriff = h('input', {
    id: `${id}-begriff`,
    type: 'search',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: false,
    enterKeyHint: 'done',
    placeholder: 'Land, Name oder Kürzel',
    'aria-label': 'Währung suchen',
    oninput: () => trefferZeichnen(),
    onkeydown: (/** @type {KeyboardEvent} */ e) => {
      if (e.key === 'Escape') zeigen(false);
      if (e.key !== 'Enter') return;
      // Enter darf das Formular nicht abschicken.
      e.preventDefault();
      const erster = begriff.value.trim() === '' ? undefined : gefunden()[0];
      if (erster) waehlen(erster.code);
    },
  });
  const treffer = h('div', { 'aria-live': 'polite' });
  const bereich = h('div', { class: 'karte waehrung-suche', id: `${id}-suche`, hidden: true }, begriff, treffer);
  const knopf = h(
    'button',
    {
      type: 'button',
      id,
      class: klasse,
      value: gewaehlt,
      'aria-expanded': 'false',
      'aria-controls': `${id}-suche`,
      onclick: () => zeigen(bereich.hidden === true),
    },
    beschriftung(gewaehlt),
  );
  if (name) knopf.setAttribute('aria-label', gewaehlt ? `${name}: ${gewaehlt}` : name);

  const gefunden = () => waehrungenSuchen(begriff.value, auchFruehere).filter((w) => !ohne.includes(w.code));

  /** @param {boolean} offen */
  function zeigen(offen) {
    bereich.hidden = !offen;
    knopf.setAttribute('aria-expanded', String(offen));
    if (!offen) {
      knopf.focus();
      return;
    }
    begriff.value = '';
    trefferZeichnen();
    begriff.focus();
  }

  /** @param {string} code */
  function waehlen(code) {
    knopf.value = code;
    knopf.textContent = beschriftung(code);
    if (name) knopf.setAttribute('aria-label', `${name}: ${code}`);
    zeigen(false);
    beiWahl?.(code);
  }

  /**
   * @param {{ code: string, name: string }[]} liste
   * @param {string[]} woerter
   */
  const zeilen = (liste, woerter) =>
    h(
      'ul',
      { class: 'liste' },
      liste.map((w) =>
        h(
          'li',
          {},
          h(
            'button',
            { type: 'button', class: 'zeilenknopf', 'data-code': w.code, 'aria-current': w.code === knopf.value ? 'true' : false, onclick: () => waehlen(w.code) },
            h('span', {}, h('strong', {}, ...markiert(w.code, woerter)), ' ', ...markiert(w.name, woerter)),
          ),
        ),
      ),
    );

  function trefferZeichnen() {
    if (begriff.value.trim() === '') {
      const reise = derReise.filter((c) => !ohne.includes(c)).map((code) => ({ code, name: waehrungsName(code) }));
      const haeufige = waehrungen()
        .slice(0, HAEUFIGE)
        .filter((w) => !ohne.includes(w.code) && !derReise.includes(w.code));
      /** @type {HTMLElement[]} */
      const teile = [];
      if (reise.length > 0) teile.push(h('p', { class: 'leise' }, 'Währungen der Reise'), zeilen(reise, []));
      if (haeufige.length > 0) teile.push(h('p', { class: 'leise' }, 'Häufige Währungen'), zeilen(haeufige, []));
      treffer.replaceChildren(...teile);
      return;
    }
    const liste = gefunden();
    const woerter = begriff.value.trim().split(/\s+/);
    if (liste.length === 0) {
      treffer.replaceChildren(h('p', { class: 'leise' }, 'Keine Währung gefunden.'));
      return;
    }
    /** @type {HTMLElement[]} */
    const teile = [zeilen(liste.slice(0, HOECHSTENS), woerter)];
    if (liste.length > HOECHSTENS) teile.push(h('p', { class: 'leise' }, `${liste.length - HOECHSTENS} weitere. Bitte genauer suchen.`));
    treffer.replaceChildren(...teile);
  }

  return { knopf, bereich };
}
