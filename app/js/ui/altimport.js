// @ts-check
/**
 * Import aus der alten App (7b, Variante A): Knopf in den Einstellungen und die Seite, auf der alles zugeordnet wird.
 */
import { altdateiAuslesen, altdateiPruefen, ImportFehler, reiseNameVorschlagen, waehrungVorschlagen } from '../altdatei.js';
import { zeitraumAnzeigen } from '../datum.js';
import { betragAnzeigen, kursAnzeigen, waehrungsName } from '../geld.js';
import { KassenFehler } from '../kasse.js';
import { ausfuehren, ausgabenAnzahl } from './bausteine.js';
import { h } from './dom.js';
import { kopfleiste } from './kopf.js';
import { waehrungsWahl } from './waehrungswahl.js';

/** So viele übersprungene Buchungen stehen einzeln da; bei einem fremden Datumsformat wären es sonst alle. */
const HOECHSTENS_UEBERSPRUNGEN = 10;

/**
 * Gewählte Datei, bis sie importiert oder abgebrochen ist. Nur im Arbeitsspeicher; nach dem Neuladen wählt man sie noch einmal.
 * @type {{ datei: import('../altdatei.js').Altdatei, name: string } | null}
 */
let offen = null;

/**
 * Knopf, der nach der XML-Datei fragt und danach die Importseite öffnet.
 * @param {import('./app.js').Kontext} kontext
 * @returns {HTMLElement}
 */
export function altimportBereich(kontext) {
  const fehler = h('p', { class: 'fehler', role: 'alert', id: 'import-fehler' });
  const datei = h('input', {
    type: 'file',
    id: 'import-datei',
    class: 'versteckt',
    accept: '.xml,text/xml,application/xml',
    tabIndex: -1,
    'aria-hidden': 'true',
    onchange: () => {
      const gewaehlt = datei.files?.[0];
      datei.value = '';
      if (!gewaehlt) return;
      void ausfuehren(fehler, async () => {
        const text = await gewaehlt.text();
        try {
          offen = { datei: altdateiPruefen(altdateiAuslesen(text)), name: reiseNameVorschlagen(gewaehlt.name) };
        } catch (f) {
          if (f instanceof ImportFehler) throw new KassenFehler(f.message);
          throw f;
        }
        kontext.gehe('import');
      });
    },
  });
  const knopf = h(
    'button',
    {
      type: 'button',
      id: 'import-waehlen',
      onclick: () => {
        fehler.textContent = '';
        datei.click();
      },
    },
    'Aus alter App importieren …',
  );
  return h('div', { class: 'altimport' }, h('p', { class: 'leise' }, 'Reise aus der alten App? Dann ihre XML-Datei wählen.'), knopf, datei, fehler);
}

/**
 * @param {import('./app.js').Kontext} kontext
 * @returns {import('./app.js').Seite}
 */
export function altimportAnsicht(kontext) {
  const { kasse } = kontext;
  const abbrechen = () => {
    offen = null;
    kontext.gehe('app-einstellungen', { ersetzen: true });
  };
  const kopf = kopfleiste({ titel: 'Reise importieren', zurueck: { text: 'Import abbrechen', tun: abbrechen } });
  if (!offen) return { kopf, inhalt: h('div', { class: 'inhalt' }, altimportBereich(kontext)) };
  const { datei } = offen;

  const name = h('input', { id: 'import-name', type: 'text', autocomplete: 'off', value: offen.name });

  const waehrungen = new Map([datei.basis, ...datei.waehrungen.map((w) => w.name)].map((n) => [n, waehrungVorschlagen(n)]));
  const waehrungsListe = [{ name: datei.basis, kurs: '' }, ...datei.waehrungen].map((w, i) => {
    const wahl = waehrungsWahl({
      id: `import-waehrung-${i}`,
      gewaehlt: waehrungen.get(w.name) ?? '',
      beschriftung: (code) => (code ? `${code} – ${waehrungsName(code)}` : 'Bitte wählen'),
      name: `Währung für ${w.name}`,
      auchFruehere: true,
      beiWahl: (code) => {
        waehrungen.set(w.name, code);
        vorschauZeichnen();
      },
    });
    const unter = w.kurs ? `1 ${datei.basis} = ${kursAnzeigen(w.kurs)}` : 'Basiswährung';
    return h('li', {}, h('span', { class: 'alt-name' }, w.name, h('span', { class: 'leise' }, unter)), wahl.knopf, wahl.bereich);
  });

  const bekannte = kasse.bekanntePersonen();
  const klein = (/** @type {string} */ text) => text.toLocaleLowerCase('de');
  const personen = new Map(datei.personen.map((n) => [n, bekannte.find((p) => klein(p.name) === klein(n))?.id ?? '']));
  const nachNamen = [...bekannte].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const personenListe = datei.personen.map((n) => {
    const auswahl = h(
      'select',
      {
        'aria-label': `Person für ${n}`,
        onchange: () => {
          personen.set(n, auswahl.value);
          vorschauZeichnen();
        },
      },
      h('option', { value: '', selected: personen.get(n) === '' }, 'neu anlegen'),
      nachNamen.map((p) => {
        const mehrfach = bekannte.some((q) => q !== p && klein(q.name) === klein(p.name));
        return h('option', { value: p.id, selected: personen.get(n) === p.id }, mehrfach ? `${p.name} (${p.reise})` : p.name);
      }),
    );
    return h('li', {}, h('span', { class: 'alt-name' }, n), auswahl);
  });

  const vorschau = h('div', { id: 'import-vorschau', 'aria-live': 'polite' });
  const fehler = h('p', { class: 'fehler', role: 'alert' });
  let abschliessen = true;
  const abschlussWahl = h(
    'div',
    { class: 'chips', id: 'import-abschliessen', role: 'group', 'aria-label': 'Danach gleich abschließen' },
    [true, false].map((wert) =>
      h(
        'button',
        {
          type: 'button',
          class: 'chip',
          'aria-pressed': String(wert === abschliessen),
          onclick: (/** @type {MouseEvent} */ e) => {
            abschliessen = wert;
            for (const chip of abschlussWahl.children) chip.setAttribute('aria-pressed', String(chip === e.currentTarget));
          },
        },
        wert ? 'Ja' : 'Nein',
      ),
    ),
  );
  const importieren = h(
    'button',
    {
      type: 'button',
      class: 'haupt',
      id: 'import-uebernehmen',
      onclick: async () => {
        // Ein zweiter Tipp während des Speicherns würde die Reise doppelt anlegen.
        importieren.disabled = true;
        await ausfuehren(fehler, async () => {
          const { reise, anzahl } = await kasse.importUebernehmen(datei, { name: name.value, waehrungen, personen, abschliessen });
          offen = null;
          kopf.replaceChildren(...fertigKopf(kontext).childNodes);
          seite.replaceChildren(...fertigTeile(kontext, reise, anzahl));
          window.scrollTo(0, 0);
          document.getElementById('import-fertig')?.focus();
        });
        importieren.disabled = false;
      },
    },
    'Reise importieren',
  );

  function vorschauZeichnen() {
    fehler.textContent = '';
    try {
      const v = kasse.importVorschau(datei, { waehrungen, personen });
      vorschau.replaceChildren(...vorschauTeile(v, datei.gekuerzt));
      importieren.disabled = v.anzahl === 0;
      importieren.textContent = v.doppelt ? 'Trotzdem importieren' : 'Reise importieren';
    } catch (f) {
      if (!(f instanceof KassenFehler)) throw f;
      vorschau.replaceChildren(h('p', { class: 'hinweis' }, f.message));
      importieren.disabled = true;
    }
  }
  vorschauZeichnen();

  const seite = h(
    'div',
    { class: 'inhalt' },
    h('label', { for: 'import-name' }, 'Name der Reise'),
    name,
    h('h2', {}, 'Währungen'),
    h('p', { class: 'leise' }, 'Welche Währung ist gemeint?'),
    h('ul', { class: 'liste zuordnung', id: 'import-waehrungen' }, waehrungsListe),
    h('h2', {}, 'Personen'),
    bekannte.length > 0 ? h('p', { class: 'leise' }, 'Gleiche Namen sind schon zugeordnet.') : null,
    h('ul', { class: 'liste zuordnung', id: 'import-personen' }, personenListe),
    h('h2', {}, 'Das wird übernommen'),
    vorschau,
    h('div', { class: 'kopf abstand' }, h('span', {}, 'Danach gleich abschließen'), abschlussWahl),
    h('p', { class: 'leise' }, 'Abgeschlossene Reisen lassen sich ansehen und teilen. Wieder öffnen geht jederzeit.'),
    importieren,
    fehler,
  );
  return { kopf, inhalt: seite };
}

/** @param {import('./app.js').Kontext} kontext */
const fertigKopf = (kontext) =>
  kopfleiste({
    titel: h('h1', { id: 'import-fertig', tabIndex: -1 }, 'Reise importiert'),
    zurueck: { text: 'Zurück zu den Reisen', tun: () => kontext.gehe('reisen', { ersetzen: true }) },
  });

/**
 * Nach dem Import: gleich die Kategorien prüfen oder später (7c).
 * @param {import('./app.js').Kontext} kontext
 * @param {import('../eintraege.js').Reise} reise
 * @param {number} anzahl
 * @returns {HTMLElement[]}
 */
function fertigTeile(kontext, reise, anzahl) {
  const fehler = h('p', { class: 'fehler', role: 'alert' });
  return [
    h(
      'div',
      { class: 'karte' },
      h('strong', {}, reise.name),
      h('p', { class: 'leise' }, `${ausgabenAnzahl(anzahl)}, die Kategorien sind automatisch gewählt. Prüfen geht auch später in der Auswertung.`),
      h(
        'div',
        { class: 'zeile' },
        h('button', { type: 'button', id: 'import-spaeter', onclick: () => kontext.gehe('reisen', { ersetzen: true }) }, 'Später'),
        h(
          'button',
          {
            type: 'button',
            class: 'haupt',
            id: 'import-kategorien',
            onclick: () =>
              ausfuehren(fehler, async () => {
                await kontext.kasse.reiseWaehlen(reise.id);
                kontext.gehe('kategorien', { ersetzen: true });
              }),
          },
          'Jetzt prüfen',
        ),
      ),
      fehler,
    ),
  ];
}

/**
 * @param {import('../kasse.js').ImportVorschau} v
 * @param {number} gekuerzt
 * @returns {HTMLElement[]}
 */
function vorschauTeile(v, gekuerzt) {
  /** @type {HTMLElement[]} */
  const teile = [];
  if (v.anzahl === 0) {
    teile.push(h('p', { class: 'hinweis' }, 'Keine Ausgabe der Datei lässt sich übernehmen.'));
  } else {
    teile.push(
      h(
        'div',
        { class: 'karte', id: 'import-summe' },
        h('div', { class: 'zeile-rechnung' }, h('span', {}, ausgabenAnzahl(v.anzahl)), h('strong', {}, betragAnzeigen(v.summe, v.basiswaehrung))),
        v.von && v.bis ? h('p', { class: 'leise' }, zeitraumAnzeigen(v.von, v.bis)) : null,
        v.salden.map(({ name, saldo }) =>
          h(
            'div',
            { class: 'zeile-rechnung' },
            h('span', {}, name),
            h('strong', { class: saldo > 0 ? 'plus' : saldo < 0 ? 'minus' : '' }, `${saldo > 0 ? '+' : ''}${betragAnzeigen(saldo, v.basiswaehrung)}`),
          ),
        ),
      ),
    );
  }
  if (v.doppelt) {
    const viele = v.doppelt.anzahl === 1 ? 'steht schon eine' : `stehen schon ${v.doppelt.anzahl}`;
    teile.push(h('p', { class: 'hinweis', id: 'import-doppelt' }, `In der Reise „${v.doppelt.name}“ ${viele} dieser Ausgaben. Der Import legt sie noch einmal an.`));
  }
  if (gekuerzt > 0) {
    teile.push(h('p', { class: 'leise' }, gekuerzt === 1 ? '1 lange Beschreibung wird gekürzt.' : `${gekuerzt} lange Beschreibungen werden gekürzt.`));
  }
  const weitere = v.uebersprungen.length - HOECHSTENS_UEBERSPRUNGEN;
  if (v.uebersprungen.length > 0) {
    teile.push(
      h(
        'div',
        { class: 'hinweis', id: 'import-uebersprungen' },
        v.uebersprungen.length === 1 ? '1 Buchung wird übersprungen:' : `${v.uebersprungen.length} Buchungen werden übersprungen:`,
        h(
          'ul',
          {},
          v.uebersprungen.slice(0, HOECHSTENS_UEBERSPRUNGEN).map((u) => h('li', {}, `${u.beschreibung || 'Ohne Beschreibung'}: ${u.grund}`)),
          weitere > 0 ? h('li', {}, `und ${weitere} weitere`) : null,
        ),
      ),
    );
  }
  return teile;
}
