// @ts-check
/**
 * Symbol zum Abgleichen im Kopf (8c): Antippen gleicht ab und sagt darunter, was dabei herauskam.
 */
import { abgleichProblem } from '../abgleich.js';
import { heute, zeitpunktAnzeigen } from '../datum.js';
import { h } from './dom.js';

/** So lange bleibt der Text unter dem Symbol nach einem Abgleich stehen. */
const TEXT_MS = 6000;

/**
 * Hat der Nutzer das Symbol angetippt? Dann steht darunter, was dabei herauskam. Gemerkt außerhalb der Ansicht,
 * weil neue Daten sie währenddessen neu zeichnen.
 */
let angetippt = false;
/** Blendet den Text wieder aus. @type {ReturnType<typeof setTimeout> | undefined} */
let ausblenden;
/** Zeichnet das Symbol, das gerade auf dem Bildschirm steht. */
let symbolZeichnen = () => {};
window.addEventListener('hashchange', () => {
  angetippt = false;
});

/**
 * Symbol zum Abgleichen für den Kopf und der Text darunter. Ohne Einrichtung gibt es beides nicht.
 * @param {import('./app.js').Kontext} kontext
 * @returns {{ knopf: HTMLElement, text: HTMLElement } | null}
 */
export function abgleichSymbol(kontext) {
  const { abgleich } = kontext;
  if (!abgleich.zustand().eingerichtet) return null;
  const text = h('div', { id: 'abgleich-text', role: 'status' });
  const knopf = h(
    'button',
    {
      type: 'button',
      class: 'link lupe',
      id: 'abgleichen',
      onclick: () => {
        angetippt = true;
        clearTimeout(ausblenden);
        void abgleich.abgleichen().then(() => {
          // Ein Problem bleibt stehen, bis man die Ansicht verlässt.
          if (abgleichProblem(abgleich.zustand(), heute(kontext.jetzt()))) return;
          clearTimeout(ausblenden);
          ausblenden = setTimeout(() => {
            angetippt = false;
            symbolZeichnen();
          }, TEXT_MS);
        });
        zeichnen();
      },
    },
    '↻',
  );

  function zeichnen() {
    const z = abgleich.zustand();
    const problem = abgleichProblem(z, heute(kontext.jetzt()));
    knopf.classList.toggle('laeuft', z.laeuft);
    knopf.classList.toggle('mit-problem', problem !== null);
    knopf.setAttribute('aria-label', problem ? 'Abgleich: Problem ansehen' : 'Jetzt abgleichen');
    text.hidden = !angetippt;
    if (!angetippt) return;
    if (problem) text.replaceChildren(problemHinweis(kontext, problem, z.zuletzt));
    else if (z.laeuft) text.replaceChildren(h('p', { class: 'abgleich-zeile' }, 'Wird abgeglichen …'));
    else if (z.fehler) text.replaceChildren(h('p', { class: 'abgleich-zeile' }, z.fehler));
    else if (z.zuletzt) text.replaceChildren(h('p', { class: 'abgleich-zeile' }, haken(), ` Abgeglichen ${zeitpunktAnzeigen(z.zuletzt, kontext.jetzt())}`));
  }
  kontext.beiAbgleich(zeichnen);
  symbolZeichnen = zeichnen;
  zeichnen();
  return { knopf, text };
}

/**
 * @param {import('./app.js').Kontext} kontext
 * @param {import('../abgleich.js').Problem} problem
 * @param {string | null} zuletzt
 */
function problemHinweis(kontext, problem, zuletzt) {
  const stand = zuletzt ? ` Zuletzt abgeglichen ${zeitpunktAnzeigen(zuletzt, kontext.jetzt())}.` : '';
  const { beheben } = problem;
  return h(
    'div',
    { class: 'hinweis abgleich-problem' },
    h('span', {}, problem.text + stand),
    beheben ? h('button', { type: 'button', class: 'link', id: 'abgleich-beheben', onclick: () => kontext.gehe(ziel(beheben)) }, 'Beheben') : null,
  );
}

/** @param {'zugang' | 'passphrase'} beheben */
export const ziel = (beheben) => (beheben === 'passphrase' ? 'abgleich/passphrase' : 'abgleich');

export const haken = () => h('span', { class: 'plus', 'aria-hidden': 'true' }, '✓');
