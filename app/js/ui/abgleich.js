// @ts-check
/**
 * Oberfläche des Abgleichs (8c): Einrichten in zwei Schritten, Abschnitt in den Einstellungen und das Symbol neben der Lupe.
 */
import { abgleichProblem } from '../abgleich.js';
import { heute, tagKurz, zeitpunktAnzeigen } from '../datum.js';
import { ausfuehren } from './bausteine.js';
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
 * Symbol zum Abgleichen für den Kopf der Ausgabenliste und der Text darunter. Ohne Einrichtung gibt es beides nicht.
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
const ziel = (beheben) => (beheben === 'passphrase' ? 'abgleich/passphrase' : 'abgleich');

const haken = () => h('span', { class: 'plus', 'aria-hidden': 'true' }, '✓');

/**
 * Abschnitt „Abgleich“ in den Einstellungen.
 * @param {import('./app.js').Kontext} kontext
 * @returns {HTMLElement}
 */
export function abgleichBereich(kontext) {
  const { abgleich } = kontext;
  const zugang = abgleich.zugang();
  if (!zugang) {
    return h(
      'div',
      {},
      h(
        'p',
        { class: 'leise' },
        'Mehrere Handys erfassen dieselben Reisen. Die Daten gehen verschlüsselt über dein privates GitHub-Repository. ' +
          'Jedes Gerät mit Token und Passphrase sieht alle Reisen.',
      ),
      h('button', { type: 'button', class: 'haupt', id: 'abgleich-einrichten', onclick: () => kontext.gehe('abgleich') }, 'Abgleich einrichten'),
    );
  }
  const karte = h('div', { class: 'karte', id: 'abgleich-stand', role: 'status' });
  const jetzt = h('button', { type: 'button', id: 'abgleich-jetzt', onclick: () => void abgleich.abgleichen() });
  const aendern = h('button', { type: 'button', id: 'abgleich-aendern' });

  function zeichnen() {
    const z = abgleich.zustand();
    const problem = abgleichProblem(z, heute(kontext.jetzt()));
    const zuletzt = z.zuletzt ? `Zuletzt synchronisiert ${zeitpunktAnzeigen(z.zuletzt, kontext.jetzt())}` : 'Noch nie synchronisiert';
    const gestoert = z.fehler !== null || z.hinweise.length > 0;
    const zeilen = [];
    if (z.laeuft) zeilen.push(h('p', { class: 'abgleich-status' }, 'Wird abgeglichen …'));
    else if (z.fehler) zeilen.push(h('p', { class: 'abgleich-status minus' }, z.vorlaeufig ? 'Gerade kein Abgleich möglich' : 'Abgleich nicht möglich'));
    else if (gestoert) zeilen.push(h('p', { class: 'abgleich-status minus' }, 'Abgleich unvollständig'));
    else zeilen.push(h('p', { class: 'abgleich-status' }, z.zuletzt ? haken() : null, ` ${zuletzt}`));
    if (!z.laeuft && z.fehler && z.vorlaeufig) zeilen.push(h('p', {}, z.fehler));
    if (!z.laeuft && problem) zeilen.push(h('p', {}, problem.text));
    if (!z.laeuft && gestoert) zeilen.push(h('p', { class: 'leise' }, `${zuletzt}. Auf diesem Gerät geht nichts verloren.`));
    else {
      zeilen.push(h('p', { class: 'leise' }, `${zugang?.eigentuemer}/${zugang?.repo}`));
      if (zugang?.tokenBis) zeilen.push(h('p', { class: 'leise' }, `Token gültig bis ${tagKurz(zugang.tokenBis)}`));
    }
    karte.replaceChildren(...zeilen);
    jetzt.textContent = gestoert ? 'Noch einmal' : 'Jetzt abgleichen';
    jetzt.disabled = z.laeuft;
    const beheben = problem?.beheben ?? 'zugang';
    aendern.textContent = beheben === 'passphrase' ? 'Passphrase eingeben' : 'Zugang ändern';
    aendern.onclick = () => kontext.gehe(ziel(beheben));
  }
  kontext.beiAbgleich(zeichnen);
  zeichnen();
  return h('div', {}, karte, h('div', { class: 'zeile' }, jetzt, aendern));
}

/**
 * Ansicht „Abgleich einrichten“: erst der Zugang zu GitHub, dann die Passphrase, falls das Gerät sie noch braucht.
 * Mit dem Parameter `passphrase` gleich die Passphrase, der Zugang bleibt.
 * @param {import('./app.js').Kontext} kontext
 * @param {string} parameter
 * @returns {HTMLElement}
 */
export function abgleichAnsicht(kontext, parameter) {
  const { abgleich, kasse } = kontext;
  const ohneReise = kasse.reisen().length === 0;
  const bisher = abgleich.zugang();
  /** Eingaben aus Schritt 1; bleiben beim Zurückgehen erhalten. Das Token liegt nur hier, bis eingerichtet ist. */
  let zugang = { eigentuemer: bisher?.eigentuemer ?? '', repo: bisher?.repo ?? 'reisekasse-daten', token: '', tokenBis: bisher?.tokenBis ?? '' };
  const ansicht = h('div', { class: 'inhalt' });
  // Ohne Reise zeigt „ausgaben“ das Formular für die erste, und sobald eine vom anderen Gerät da ist, deren Ausgaben.
  const verlassen = () => kontext.gehe(ohneReise ? 'ausgaben' : 'einstellungen');

  /** Nach dem Einrichten gleich der erste Abgleich, dann zurück zu den Reisen oder Einstellungen. */
  async function abschliessen() {
    await abgleich.abgleichen();
    // Wer inzwischen woandershin gegangen ist, bleibt dort.
    if (!ansicht.isConnected) return;
    const { fehler, hinweise } = abgleich.zustand();
    kontext.melde(['Der Abgleich ist eingerichtet.', fehler, ...hinweise].filter(Boolean).join(' '));
    if (!ohneReise) kontext.gehe('einstellungen', { ersetzen: true });
    else kontext.gehe(kasse.reisen().length > 0 ? 'reisen' : 'ausgaben', { ersetzen: true });
  }

  /**
   * Formular eines Schritts; während die App arbeitet, ist der Knopf gesperrt.
   * @param {{ zurueck: { text: string, tun: () => void }, schritt: string | null, titel: string, knopf: string, laeuft: string }} rahmen
   * @param {(HTMLElement | null)[]} felder
   * @param {() => Promise<void>} absenden
   */
  function formular({ zurueck, schritt, titel, knopf: beschriftung, laeuft }, felder, absenden) {
    const fehler = h('p', { class: 'fehler', role: 'alert', id: 'abgleich-fehler' });
    const knopf = h('button', { type: 'submit', class: 'haupt', id: 'abgleich-weiter' }, beschriftung);
    return h(
      'form',
      {
        novalidate: true,
        onsubmit: async (/** @type {SubmitEvent} */ e) => {
          e.preventDefault();
          knopf.disabled = true;
          knopf.textContent = laeuft;
          await ausfuehren(fehler, absenden);
          knopf.disabled = false;
          knopf.textContent = beschriftung;
        },
      },
      h('button', { type: 'button', class: 'link zurueck', id: 'abgleich-zurueck', onclick: zurueck.tun }, `‹ ${zurueck.text}`),
      schritt ? h('p', { class: 'leise schritt' }, schritt) : null,
      h('h1', {}, titel),
      felder,
      fehler,
      h('div', { class: 'unten-fest' }, knopf),
    );
  }

  const hinaus = { text: ohneReise ? 'Zurück' : 'Einstellungen', tun: verlassen };

  function schrittZugang() {
    const name = textfeld({ id: 'abgleich-name', value: zugang.eigentuemer });
    const repo = textfeld({ id: 'abgleich-repo', value: zugang.repo });
    const token = geheimfeld({ id: 'abgleich-token', value: zugang.token, placeholder: bisher ? 'Unverändert' : '' }, false);
    const bis = h('input', { id: 'abgleich-bis', type: 'date', value: zugang.tokenBis });
    ansicht.replaceChildren(
      formular(
        { zurueck: hinaus, schritt: 'Schritt 1 von 2', titel: 'Zugang zu GitHub', knopf: 'Weiter', laeuft: 'Wird geprüft …' },
        [
          h('label', { for: 'abgleich-name' }, 'Benutzername bei GitHub'),
          name,
          h('label', { for: 'abgleich-repo' }, 'Daten-Repository'),
          repo,
          h('label', { for: 'abgleich-token' }, 'Token'),
          token.zeile,
          h('label', { for: 'abgleich-bis' }, 'Token gültig bis'),
          bis,
          h('p', { class: 'leise' }, 'Das Datum steht bei GitHub neben dem Token. Die App erinnert dich zwei Wochen vorher. Ohne Ablauf leer lassen.'),
        ],
        async () => {
          zugang = { eigentuemer: name.value, repo: repo.value, token: token.feld.value, tokenBis: bis.value };
          const passphrase = await abgleich.zugangPruefen(zugang);
          if (!ansicht.isConnected) return;
          if (passphrase !== 'bekannt') return schrittPassphrase(passphrase === 'neu');
          await abgleich.einrichten({ ...zugang, passphrase: null });
          await abschliessen();
        },
      ),
    );
  }

  /** @param {boolean} erstesGeraet */
  function schrittPassphrase(erstesGeraet) {
    const nurPassphrase = parameter === 'passphrase' && bisher !== null;
    const passphrase = geheimfeld({ id: 'abgleich-passphrase' }, true);
    ansicht.replaceChildren(
      formular(
        {
          zurueck: nurPassphrase ? hinaus : { text: 'Zurück', tun: schrittZugang },
          schritt: nurPassphrase ? null : 'Schritt 2 von 2',
          titel: erstesGeraet ? 'Passphrase ausdenken' : 'Passphrase eingeben',
          knopf: 'Abgleich einschalten',
          laeuft: 'Wird eingerichtet …',
        },
        [
          h(
            'p',
            {},
            erstesGeraet
              ? 'Das ist dein erstes Gerät. Mit der Passphrase werden alle Reisen verschlüsselt, bevor sie zu GitHub gehen.'
              : 'Der Abgleich ist schon auf einem anderen Gerät eingerichtet. Gib die Passphrase ein, die du dort festgelegt hast.',
          ),
          h('label', { for: 'abgleich-passphrase' }, erstesGeraet ? 'Neue Passphrase' : 'Passphrase'),
          passphrase.zeile,
          erstesGeraet ? h('p', { class: 'leise' }, 'Mindestens 12 Zeichen, am besten mehrere Wörter. Du brauchst sie auf jedem weiteren Gerät einmal.') : null,
          erstesGeraet
            ? h(
                'p',
                { class: 'hinweis' },
                h('strong', {}, 'Passphrase gut aufheben.'),
                ' Ohne sie kommt niemand mehr an die Daten auf GitHub, auch du nicht. Die Reisen auf deinen Geräten bleiben.',
              )
            : null,
        ],
        async () => {
          if (nurPassphrase) await abgleich.passphraseEingeben(passphrase.feld.value);
          else await abgleich.einrichten({ ...zugang, passphrase: passphrase.feld.value });
          await abschliessen();
        },
      ),
    );
    passphrase.feld.focus();
  }

  if (parameter === 'passphrase' && bisher) schrittPassphrase(false);
  else schrittZugang();
  return ansicht;
}

/**
 * Textfeld für Namen und Geheimes: ohne Vorschläge, Großschreibung und Rechtschreibprüfung, die manche Browser im Netz machen.
 * @param {Record<string, unknown>} eigenschaften
 */
function textfeld(eigenschaften) {
  const feld = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'none', ...eigenschaften });
  feld.setAttribute('spellcheck', 'false');
  feld.setAttribute('autocorrect', 'off');
  return feld;
}

/**
 * @param {{ id: string, value?: string, placeholder?: string }} eigenschaften
 * @param {boolean} sichtbar
 */
function geheimfeld(eigenschaften, sichtbar) {
  const feld = textfeld({ ...eigenschaften, type: sichtbar ? 'text' : 'password' });
  const knopf = h(
    'button',
    {
      type: 'button',
      class: 'fest',
      id: `${eigenschaften.id}-zeigen`,
      onclick: () => {
        feld.type = feld.type === 'password' ? 'text' : 'password';
        knopf.textContent = feld.type === 'password' ? 'Anzeigen' : 'Verbergen';
      },
    },
    sichtbar ? 'Verbergen' : 'Anzeigen',
  );
  return { feld, zeile: h('div', { class: 'zeile' }, feld, knopf) };
}
