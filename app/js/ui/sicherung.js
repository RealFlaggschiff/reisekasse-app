// @ts-check
/**
 * Sicherung (4f, seit 10a verschlüsselt): speichern über den Teilen-Dialog oder als Download, einlesen aus einer Datei.
 * In den Einstellungen beides, beim ersten Start nur das Einlesen.
 */
import { ausfuehren, geheimfeld } from './bausteine.js';
import { h } from './dom.js';
import { brauchtNeuenTipp, dateiWeitergeben } from './teilen.js';

/**
 * Satz über das, was eine Sicherung ändert, z. B. „9 Einträge kommen neu dazu, 2 ersetzen ältere Fassungen.“
 * @param {import('../kasse.js').SicherungsZaehlung} z
 */
function aenderungenText(z) {
  const teile = [];
  if (z.neu > 0) teile.push(z.neu === 1 ? '1 Eintrag kommt neu dazu' : `${z.neu} Einträge kommen neu dazu`);
  if (z.aktualisiert > 0) teile.push(z.aktualisiert === 1 ? '1 ersetzt eine ältere Fassung' : `${z.aktualisiert} ersetzen ältere Fassungen`);
  return teile.length > 0 ? `${teile.join(', ')}.` : '';
}

/**
 * Abschnitt zum Speichern und Einlesen einer Sicherung.
 * @param {import('./app.js').Kontext} kontext
 * @param {{ speichern: boolean }} optionen Ohne `speichern` nur das Einlesen (beim ersten Start).
 * @returns {HTMLElement}
 */
export function sicherungsBereich(kontext, optionen) {
  const { kasse, abgleich } = kontext;
  const status = h('p', { class: 'leise', role: 'status', id: 'sicherung-status' });
  const fehler = h('p', { class: 'fehler', role: 'alert', id: 'sicherung-fehler' });
  const uebersicht = h('div', { class: 'karte', id: 'sicherung-uebersicht', hidden: true });
  /** Hier fragt die App nach der Passphrase. Kein `form`: Beim ersten Start steht der Abschnitt schon in einem. */
  const eingabe = h('div', { class: 'karte', id: 'sicherung-eingabe', hidden: true });

  /** @param {HTMLElement} karte @param {(Node | string)[]} [inhalt] Ohne Inhalt verschwindet die Karte. */
  const fuellen = (karte, inhalt = []) => {
    karte.replaceChildren(...inhalt);
    karte.hidden = inhalt.length === 0;
  };
  /** Räumt auf, was von einem früheren Vorgang noch dasteht. */
  const leeren = () => {
    fuellen(eingabe);
    fuellen(uebersicht);
    status.textContent = '';
  };
  const abbrechen = () => h('button', { type: 'button', class: 'link', id: 'sicherung-eingabe-abbrechen', onclick: () => fuellen(eingabe) }, 'Abbrechen');

  /**
   * Fragt nach der Passphrase. Das Verschlüsseln dauert absichtlich spürbar lange; wer solange abbricht oder die Seite
   * verlässt, bekommt danach nichts mehr.
   * @param {{ oben: Node[], unten: Node[], knopf: string, laeuft: string }} texte
   * @param {(passphrase: string) => Promise<() => Promise<void> | void>} arbeiten Liefert, was mit dem Ergebnis geschieht.
   */
  function passphraseFragen({ oben, unten, knopf: beschriftung, laeuft }, arbeiten) {
    const passphrase = geheimfeld({ id: 'sicherung-passphrase' }, true);
    const fehlerPassphrase = h('p', { class: 'fehler', role: 'alert', id: 'sicherung-passphrase-fehler' });
    const absenden = async () => {
      if (knopf.disabled) return;
      knopf.disabled = true;
      knopf.textContent = laeuft;
      await ausfuehren(fehlerPassphrase, async () => {
        const danach = await arbeiten(passphrase.feld.value);
        if (knopf.isConnected) await danach();
      });
      knopf.disabled = false;
      knopf.textContent = beschriftung;
    };
    const knopf = h('button', { type: 'button', class: 'haupt', id: 'sicherung-weiter', onclick: absenden }, beschriftung);
    passphrase.feld.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      void absenden();
    });
    fuellen(eingabe, [...oben, passphrase.zeile, ...unten, fehlerPassphrase, knopf, abbrechen()]);
    passphrase.feld.focus();
  }

  /** @param {File} gesichert */
  async function weitergeben(gesichert) {
    if (brauchtNeuenTipp(gesichert)) {
      fuellen(eingabe, [
        h('p', {}, h('strong', {}, 'Die Sicherung ist verschlüsselt.')),
        h('button', { type: 'button', class: 'haupt', id: 'sicherung-weitergeben', onclick: () => ausfuehren(fehler, () => weitergeben(gesichert)) }, 'Datei speichern'),
        abbrechen(),
      ]);
      return;
    }
    const ergebnis = await dateiWeitergeben(gesichert);
    // Nach dem Abbrechen im Teilen-Dialog bleibt die Karte für einen neuen Versuch stehen.
    if (ergebnis === 'abgebrochen') return;
    leeren();
    status.textContent = ergebnis === 'geteilt' ? 'Sicherung weitergegeben.' : `Sicherung als Download gespeichert: ${gesichert.name}`;
  }

  async function sichern() {
    leeren();
    const { dateiname, text } = kasse.sicherungErstellen();
    const alsDatei = (/** @type {string} */ inhalt) => new File([inhalt], dateiname, { type: 'application/json' });
    const ohneEingabe = await abgleich.sicherungVerschluesseln(text, null);
    if (ohneEingabe !== null) return weitergeben(alsDatei(ohneEingabe));
    passphraseFragen(
      {
        oben: [h('label', { for: 'sicherung-passphrase' }, 'Passphrase für diese Sicherung')],
        unten: [
          h('p', { class: 'leise' }, 'Mindestens 12 Zeichen, am besten mehrere Wörter.'),
          h('p', { class: 'hinweis' }, h('strong', {}, 'Gut aufheben.'), ' Ohne die Passphrase lässt sich die Datei nie mehr öffnen. Die App merkt sie sich nicht.'),
        ],
        knopf: 'Verschlüsselt speichern',
        laeuft: 'Wird verschlüsselt …',
      },
      async (passphrase) => {
        const datei = await abgleich.sicherungVerschluesseln(text, passphrase);
        return () => (datei === null ? undefined : weitergeben(alsDatei(datei)));
      },
    );
  }

  /** @param {string} datei */
  async function einlesenAus(datei) {
    leeren();
    const text = await abgleich.sicherungOeffnen(datei, null);
    if (text !== null) return zeigen(kasse.sicherungPruefen(text));
    passphraseFragen(
      {
        oben: [h('p', {}, h('strong', {}, 'Diese Sicherung ist verschlüsselt')), h('label', { for: 'sicherung-passphrase' }, 'Passphrase')],
        unten: [h('p', { class: 'leise' }, 'Die Passphrase, mit der die Sicherung gespeichert wurde. Bei eingerichtetem Abgleich ist es dessen Passphrase.')],
        knopf: 'Öffnen',
        laeuft: 'Wird geöffnet …',
      },
      async (passphrase) => {
        const geoeffnet = await abgleich.sicherungOeffnen(datei, passphrase);
        return () => {
          if (geoeffnet === null) return;
          const geprueft = kasse.sicherungPruefen(geoeffnet);
          fuellen(eingabe);
          zeigen(geprueft);
        };
      },
    );
  }

  const datei = h('input', {
    type: 'file',
    id: 'sicherung-datei',
    class: 'versteckt',
    accept: '.json,application/json',
    tabIndex: -1,
    'aria-hidden': 'true',
    onchange: () => {
      const gewaehlt = datei.files?.[0];
      datei.value = '';
      if (!gewaehlt) return;
      void ausfuehren(fehler, async () => einlesenAus(await gewaehlt.text()));
    },
  });

  /** @param {ReturnType<import('../kasse.js').Kasse['sicherungPruefen']>} geprueft */
  function zeigen({ sicherung, uebersicht: u }) {
    const erstellt = new Date(u.erstellt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
    const nichtsNeu = u.neu + u.aktualisiert === 0;
    const uebernehmen = h(
      'button',
      {
        type: 'button',
        class: 'haupt',
        id: 'sicherung-uebernehmen',
        onclick: () =>
          ausfuehren(fehler, async () => {
            const ergebnis = await kasse.sicherungUebernehmen(sicherung);
            kontext.melde(`Sicherung eingelesen. ${aenderungenText(ergebnis)}`);
            kontext.gehe('reisen');
          }),
      },
      'Übernehmen',
    );
    fuellen(uebersicht, [
      h('p', {}, h('strong', {}, `Sicherung vom ${erstellt}`)),
      u.reisen.length > 0
        ? h(
            'ul',
            { class: 'sicherung-reisen' },
            u.reisen.map((r) => h('li', {}, r.name, h('span', { class: 'leise' }, ` · ${r.geloescht ? 'gelöscht, kommt nicht zurück' : r.buchungen === 1 ? '1 Eintrag' : `${r.buchungen} Einträge`}`))),
          )
        : h('p', { class: 'leise' }, 'Die Sicherung enthält keine Reisen.'),
      h('p', { id: 'sicherung-aenderungen' }, nichtsNeu ? (u.reisen.some((r) => r.geloescht) ? 'Es gibt nichts zu übernehmen.' : 'Alles aus dieser Sicherung ist schon auf diesem Gerät.') : aenderungenText(u)),
      ...(nichtsNeu ? [] : [uebernehmen]),
      h('button', { type: 'button', class: 'link', id: 'sicherung-abbrechen', onclick: () => fuellen(uebersicht) }, nichtsNeu ? 'Schließen' : 'Abbrechen'),
    ]);
  }

  const einlesen = h(
    'button',
    {
      type: 'button',
      id: 'sicherung-einlesen',
      onclick: () => {
        fehler.textContent = '';
        datei.click();
      },
    },
    optionen.speichern ? 'Einlesen …' : 'Sicherung einlesen …',
  );

  const speichern = optionen.speichern
    ? h(
        'button',
        {
          type: 'button',
          id: 'sicherung-speichern',
          onclick: () => ausfuehren(fehler, sichern),
        },
        'Speichern',
      )
    : null;

  return h(
    'div',
    { class: 'sicherung' },
    optionen.speichern
      ? h(
          'p',
          { class: 'leise' },
          'Speichert alle Reisen in einer Datei, zum Beispiel in „Dateien“ oder per Mail an dich selbst. ' +
            (abgleich.sicherungOhneEingabe()
              ? 'Die Datei ist verschlüsselt, mit der Passphrase deines Abgleichs. Heb die Passphrase gut auf, ohne sie lässt sich die Datei nicht öffnen.'
              : 'Die Datei ist mit einer Passphrase verschlüsselt.'),
        )
      : h('p', { class: 'leise' }, 'Schon Reisen in einer Sicherung? Dann hier einlesen statt neu anlegen.'),
    h('div', { class: 'zeile' }, speichern, einlesen),
    datei,
    eingabe,
    status,
    fehler,
    uebersicht,
  );
}
