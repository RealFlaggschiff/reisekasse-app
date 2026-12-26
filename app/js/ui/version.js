// @ts-check
/**
 * Version in den Einstellungen, die Suche nach einer neuen und der Hinweis, wenn eine geladen wurde (R15).
 */
import { VERSION } from '../version.js';
import { h } from './dom.js';

/** So lange darf die Suche samt Laden dauern. */
const SUCHE_MS = 30_000;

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
  dienst.addEventListener('controllerchange', () => void versionErfragen(dienst, wurzel));
  void versionErfragen(dienst, wurzel);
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
 * Karte oben auf „Was ist neu?“: sucht sofort nach einer neuen Version und sagt, ob es eine gibt (10g, Variante B).
 * Neu starten kann man über den Hinweis, der dann über der App erscheint. Solange die Karte auf dem Bildschirm steht, sucht sie
 * erneut, wenn man in die App zurückkehrt oder im Hintergrund eine neue Version geladen wurde, sonst widerspräche sie dem Hinweis.
 * @param {ServiceWorkerContainer} dienst
 * @returns {HTMLElement}
 */
export function updateKarte(dienst) {
  const titel = h('strong');
  const zusatz = h('div', { class: 'leise' });
  const erneut = h('button', { type: 'button', class: 'link', id: 'update-erneut', hidden: true, onclick: () => void suchen() }, 'Erneut');
  let laeuft = false;

  /** @param {string} was @param {string} dazu @param {boolean} nochmal */
  function zeigen(was, dazu, nochmal) {
    titel.textContent = was;
    zusatz.textContent = dazu;
    erneut.hidden = !nochmal;
  }
  async function suchen() {
    if (laeuft) return;
    laeuft = true;
    // „Erneut“ bleibt nach dem Antippen stehen, sonst springt die Zeile.
    zeigen('Es wird gesucht …', `Version ${VERSION}`, !erneut.hidden);
    try {
      const neueste = await neuesteVersionLaden(dienst);
      if (neueste === VERSION) zeigen('Du hast die neueste Version', `Version ${VERSION} · eben geprüft`, true);
      else zeigen(`Version ${neueste} ist da`, `Installiert ist ${VERSION}`, false);
    } catch (fehler) {
      console.info('Suche nach einer neuen Version:', fehler);
      zeigen('Keine Verbindung', 'Bitte später noch einmal versuchen.', true);
    } finally {
      laeuft = false;
    }
  }
  const karte = h('div', { class: 'karte kopf' }, h('div', { id: 'update-stand', role: 'status' }, titel, zusatz), erneut);
  const abmelden = new AbortController();
  const nochmalSuchen = () => {
    if (!karte.isConnected) abmelden.abort();
    else if (document.visibilityState === 'visible') void suchen();
  };
  dienst.addEventListener('controllerchange', nochmalSuchen, { signal: abmelden.signal });
  document.addEventListener('visibilitychange', nochmalSuchen, { signal: abmelden.signal });
  void suchen();
  return karte;
}

/**
 * Sucht nach einer neuen Version, wartet, bis sie ganz geladen ist, und nennt die, die danach bereitsteht.
 * Wirft, wenn der Server nicht antwortet oder die neue Version sich nicht vollständig laden lässt.
 * @param {ServiceWorkerContainer} dienst
 * @returns {Promise<string>}
 */
async function neuesteVersionLaden(dienst) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let uhr;
  const zuLange = new Promise((_, ablehnen) => {
    uhr = setTimeout(() => ablehnen(new Error('Die Suche dauert zu lange.')), SUCHE_MS);
  });
  const suche = async () => {
    const anmeldung = await dienst.getRegistration();
    if (!anmeldung) throw new Error('Der Service Worker ist nicht angemeldet.');
    await anmeldung.update();
    const neuer = anmeldung.installing ?? anmeldung.waiting;
    if (neuer) await bereit(neuer);
    if (!anmeldung.active) throw new Error('Es ist keine Version geladen.');
    return versionVon(anmeldung.active);
  };
  try {
    return await Promise.race([suche(), zuLange]);
  } finally {
    clearTimeout(uhr);
  }
}

/**
 * Wartet, bis ein neuer Service Worker alle Dateien geladen und übernommen hat.
 * @param {ServiceWorker} arbeiter
 * @returns {Promise<void>}
 */
function bereit(arbeiter) {
  return new Promise((fertig, ablehnen) => {
    const pruefen = () => {
      if (arbeiter.state === 'activated') fertig();
      if (arbeiter.state === 'redundant') ablehnen(new Error('Die neue Version ließ sich nicht vollständig laden.'));
    };
    arbeiter.addEventListener('statechange', pruefen);
    pruefen();
  });
}

/**
 * Fragt einen Service Worker nach seiner Version.
 * @param {ServiceWorker} arbeiter
 * @returns {Promise<string>}
 */
function versionVon(arbeiter) {
  return new Promise((fertig) => {
    const kanal = new MessageChannel();
    kanal.port1.onmessage = ({ data }) => fertig(String(data));
    arbeiter.postMessage('version', [kanal.port2]);
  });
}

/**
 * Zeigt den Hinweis, wenn der Service Worker eine andere Version hat. Beim allerersten Start gibt es noch keinen.
 * @param {ServiceWorkerContainer} dienst
 * @param {HTMLElement} wurzel
 */
async function versionErfragen(dienst, wurzel) {
  if (!dienst.controller) return;
  const version = await versionVon(dienst.controller);
  if (version !== VERSION) hinweisZeigen(wurzel, version);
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
