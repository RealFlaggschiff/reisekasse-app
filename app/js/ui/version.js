// @ts-check
/**
 * Version in den Einstellungen und der Hinweis, wenn im Hintergrund eine neue geladen wurde (R15).
 */
import { VERSION } from '../version.js';
import { h } from './dom.js';

/**
 * Letzte Zeile der Einstellungen: nennt die Version und öffnet „Was ist neu?“.
 * @param {import('./app.js').Kontext} kontext
 * @returns {HTMLElement}
 */
export function versionsZeile(kontext) {
  return h(
    'ul',
    { class: 'liste version' },
    h(
      'li',
      {},
      h(
        'button',
        { type: 'button', class: 'zeilenknopf', id: 'version', onclick: () => kontext.gehe('versionen') },
        h('span', {}, 'Was ist neu?'),
        h('span', { class: 'leise' }, `Version ${VERSION} `, h('span', { 'aria-hidden': 'true' }, '›')),
      ),
    ),
  );
}

/**
 * Meldet den Service Worker an und zeigt über der App einen Hinweis, sobald er eine andere Version bereithält als die,
 * die gerade läuft. Der Hinweis steht außerhalb der Ansichten, damit er keine Eingaben stört und beim Wechseln bleibt.
 * @param {ServiceWorkerContainer} dienst
 * @param {HTMLElement} wurzel Element der App; der Hinweis kommt davor.
 */
export async function neueVersionBeobachten(dienst, wurzel) {
  dienst.addEventListener('controllerchange', () => versionErfragen(dienst, wurzel));
  versionErfragen(dienst, wurzel);
  const anmeldung = await dienst.register('sw.js');
  // Eine App vom Home-Bildschirm startet beim Öffnen oft nicht neu, dann sucht der Browser nicht von selbst.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    anmeldung.update().catch(() => {
      // Ohne Netz normal: Beim nächsten Öffnen kommt der nächste Versuch.
    });
  });
}

/**
 * Fragt den Service Worker nach seiner Version. Beim allerersten Start gibt es noch keinen.
 * @param {ServiceWorkerContainer} dienst
 * @param {HTMLElement} wurzel
 */
function versionErfragen(dienst, wurzel) {
  const kanal = new MessageChannel();
  kanal.port1.onmessage = ({ data }) => {
    if (typeof data === 'string' && data !== VERSION) hinweisZeigen(wurzel, data);
  };
  dienst.controller?.postMessage('version', [kanal.port2]);
}

/**
 * @param {HTMLElement} wurzel
 * @param {string} version
 */
function hinweisZeigen(wurzel, version) {
  document.getElementById('neue-version')?.remove();
  wurzel.before(
    h(
      'div',
      { class: 'neue-version', id: 'neue-version', role: 'status' },
      h('span', {}, `Neue Version ${version} geladen.`),
      h('button', { type: 'button', class: 'link', onclick: () => location.reload() }, 'Neu starten'),
    ),
  );
}
