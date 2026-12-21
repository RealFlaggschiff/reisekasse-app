// @ts-check
/**
 * Einfache Sicherung (4f): speichern über den Teilen-Dialog oder als Download, einlesen aus einer Datei.
 * In den Einstellungen beides, beim ersten Start nur das Einlesen.
 */
import { ausfuehren } from './bausteine.js';
import { h } from './dom.js';

/**
 * Gibt die Datei weiter: am Handy über den Teilen-Dialog (z. B. „In Dateien sichern“ oder Mail), sonst als Download.
 * @param {string} dateiname
 * @param {string} text
 * @returns {Promise<'geteilt' | 'gespeichert' | 'abgebrochen'>}
 */
export async function dateiWeitergeben(dateiname, text) {
  const datei = new File([text], dateiname, { type: 'application/json' });
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [datei] })) {
    try {
      await navigator.share({ files: [datei] });
      return 'geteilt';
    } catch (fehler) {
      if (fehler instanceof DOMException && fehler.name === 'AbortError') return 'abgebrochen';
      // NotAllowedError: Teilen hier nicht erlaubt; dann als Download.
      if (!(fehler instanceof DOMException && fehler.name === 'NotAllowedError')) throw fehler;
    }
  }
  const adresse = URL.createObjectURL(datei);
  const verweis = h('a', { href: adresse, download: dateiname, hidden: true });
  document.body.append(verweis);
  verweis.click();
  verweis.remove();
  setTimeout(() => URL.revokeObjectURL(adresse), 60_000);
  return 'gespeichert';
}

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
  const { kasse } = kontext;
  const status = h('p', { class: 'leise', role: 'status', id: 'sicherung-status' });
  const fehler = h('p', { class: 'fehler', role: 'alert', id: 'sicherung-fehler' });
  const uebersicht = h('div', { class: 'karte', id: 'sicherung-uebersicht', hidden: true });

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
      void ausfuehren(fehler, async () => {
        uebersicht.hidden = true;
        status.textContent = '';
        zeigen(kasse.sicherungPruefen(await gewaehlt.text()));
      });
    },
  });

  /** @param {ReturnType<import('../kasse.js').Kasse['sicherungPruefen']>} geprueft */
  function zeigen({ sicherung, uebersicht: u }) {
    const erstellt = new Date(u.erstellt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
    const nichtsNeu = u.neu + u.aktualisiert === 0;
    const schliessen = () => {
      uebersicht.hidden = true;
      uebersicht.replaceChildren();
    };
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
    uebersicht.replaceChildren(
      h('p', {}, h('strong', {}, `Sicherung vom ${erstellt}`)),
      u.reisen.length > 0
        ? h(
            'ul',
            { class: 'sicherung-reisen' },
            u.reisen.map((r) => h('li', {}, r.name, h('span', { class: 'leise' }, ` · ${r.buchungen === 1 ? '1 Eintrag' : `${r.buchungen} Einträge`}`))),
          )
        : h('p', { class: 'leise' }, 'Die Sicherung enthält keine Reisen.'),
      h('p', { id: 'sicherung-aenderungen' }, nichtsNeu ? 'Alles aus dieser Sicherung ist schon auf diesem Gerät.' : aenderungenText(u)),
      ...(nichtsNeu ? [] : [uebernehmen]),
      h('button', { type: 'button', class: 'link', id: 'sicherung-abbrechen', onclick: schliessen }, nichtsNeu ? 'Schließen' : 'Abbrechen'),
    );
    uebersicht.hidden = false;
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
          onclick: () =>
            ausfuehren(fehler, async () => {
              status.textContent = '';
              const { dateiname, text } = kasse.sicherungErstellen();
              const ergebnis = await dateiWeitergeben(dateiname, text);
              if (ergebnis === 'geteilt') status.textContent = 'Sicherung weitergegeben.';
              if (ergebnis === 'gespeichert') status.textContent = `Sicherung als Download gespeichert: ${dateiname}`;
            }),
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
            'Die Datei ist nicht verschlüsselt: Wer sie bekommt, kann alle Ausgaben lesen.',
        )
      : h('p', { class: 'leise' }, 'Schon Reisen in einer Sicherung? Dann hier einlesen statt neu anlegen.'),
    h('div', { class: 'zeile' }, speichern, einlesen),
    datei,
    status,
    fehler,
    uebersicht,
  );
}
