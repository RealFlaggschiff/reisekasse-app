// @ts-check
/**
 * Währungen und Geldbeträge. Beträge sind ganze Zahlen in der kleinsten Einheit der Währung (R1).
 */
import { beschreibungVergleichbar } from './kategorien.js';
import { FRUEHERE, HEUTIGE } from './waehrungsliste.js';

/** @typedef {{ code: string, name: string, suchwoerter: string }} Waehrung */

/** @param {readonly import('./waehrungsliste.js').Zeile[]} zeilen @returns {Waehrung[]} */
const alsWaehrungen = (zeilen) => zeilen.map(([code, name, suchwoerter]) => ({ code, name, suchwoerter }));

/** @type {readonly Waehrung[]} */
const NUR_HEUTIGE = alsWaehrungen(HEUTIGE);
/** @type {readonly Waehrung[]} */
const ALLE = [...NUR_HEUTIGE, ...alsWaehrungen(FRUEHERE)];
const NAMEN = new Map(ALLE.map((w) => [w.code, w.name]));

/**
 * Deutscher Name einer Währung, auch einer abgeschafften (z. B. in einer alten Reise).
 * @param {string} code
 */
export function waehrungsName(code) {
  return NAMEN.get(code) ?? code;
}

/**
 * Ob die App die Währung kennt, heutige und abgeschaffte.
 * @param {string} code
 */
export function istWaehrung(code) {
  return NAMEN.has(code);
}

/**
 * Heute gültige Währungen, häufige zuerst, dann nach Kürzel.
 * @param {boolean} [auchFruehere] Dahinter auch die abgeschafften, für alte Reisen.
 * @returns {readonly Waehrung[]}
 */
export function waehrungen(auchFruehere = false) {
  return auchFruehere ? ALLE : NUR_HEUTIGE;
}

/**
 * Sucht in Kürzel, Name, Ländern und anderen Schreibweisen; Schreibweise und Umlaute sind egal, alle Wörter müssen vorkommen.
 * Zuerst passende Kürzel, dann Treffer am Wortanfang, dann der Rest.
 * @param {string} begriff
 * @param {boolean} [auchFruehere] Wie bei `waehrungen`.
 * @returns {Waehrung[]} Leer ohne Suchwort.
 */
export function waehrungenSuchen(begriff, auchFruehere = false) {
  // Ein Bindestrich trennt Wörter, damit „Dollar“ den US-Dollar am Wortanfang findet.
  const vergleichbar = (/** @type {string} */ text) => beschreibungVergleichbar(text.replaceAll('-', ' '));
  const gesucht = vergleichbar(begriff);
  if (gesucht === '') return [];
  const woerter = gesucht.split(' ');
  /** @type {[Waehrung[], Waehrung[], Waehrung[]]} */
  const stufen = [[], [], []];
  for (const w of waehrungen(auchFruehere)) {
    const text = ` ${vergleichbar(`${w.code} ${w.name} ${w.suchwoerter}`)}`;
    if (!woerter.every((wort) => text.includes(wort))) continue;
    if (w.code.toLowerCase().startsWith(gesucht)) stufen[0].push(w);
    else if (woerter.every((wort) => text.includes(` ${wort}`))) stufen[1].push(w);
    else stufen[2].push(w);
  }
  return stufen.flat();
}

/** Fehler beim Lesen eines Betrags, mit Meldung für die Oberfläche. */
export class GeldFehler extends Error {
  /** @param {string} meldung */
  constructor(meldung) {
    super(meldung);
    this.name = 'GeldFehler';
  }
}

/** Mehr Stellen vor dem Komma sind für eine Reisekasse unsinnig und blieben nicht mehr genau. */
const HOECHSTENS_GANZE_STELLEN = 12;

/**
 * Nachkommastellen der Währung nach ISO 4217, z. B. EUR 2, JPY 0, KWD 3.
 * @param {string} code
 */
export function nachkommastellen(code) {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
}

/**
 * Liest einen eingetippten Betrag in die kleinste Einheit der Währung, ohne Fließkomma.
 * Komma ist das Dezimalzeichen; ein einzelner Punkt gilt als Dezimalpunkt, außer er trennt Tausender („1.234“).
 * Leerzeichen werden ignoriert.
 * @param {string} text
 * @param {string} code
 * @returns {number}
 */
export function betragLesen(text, code) {
  const stellen = nachkommastellen(code);
  const t = text.replace(/[\s\u00a0\u202f]/g, '');
  if (t === '') throw new GeldFehler('Der Betrag fehlt.');
  if (!/^[\d.,]+$/.test(t)) throw new GeldFehler('Der Betrag ist keine gültige Zahl.');

  let ganz = t;
  let bruch = '';
  if (t.includes(',')) {
    const teile = t.split(',');
    if (teile.length !== 2) throw new GeldFehler('Der Betrag ist keine gültige Zahl.');
    ganz = ohneTausenderpunkte(teile[0] ?? '');
    bruch = teile[1] ?? '';
  } else if (t.includes('.')) {
    const teile = t.split('.');
    const dezimalpunkt = teile.length === 2 && ((teile[1] ?? '').length !== 3 || stellen >= 3);
    if (dezimalpunkt) {
      ganz = teile[0] ?? '';
      bruch = teile[1] ?? '';
    } else {
      ganz = ohneTausenderpunkte(t);
    }
  }
  if (!/^\d*$/.test(ganz) || !/^\d*$/.test(bruch) || (ganz === '' && bruch === '')) {
    throw new GeldFehler('Der Betrag ist keine gültige Zahl.');
  }
  if (bruch.length > stellen) {
    throw new GeldFehler(
      stellen === 0 ? `${code} hat keine Nachkommastellen.` : `Zu viele Nachkommastellen (${code} hat ${stellen}).`,
    );
  }
  const ganzOhneNullen = ganz.replace(/^0+/, '');
  if (ganzOhneNullen.length > HOECHSTENS_GANZE_STELLEN) throw new GeldFehler('Der Betrag ist zu groß.');
  return Number(ganzOhneNullen || '0') * 10 ** stellen + Number(bruch.padEnd(stellen, '0') || '0');
}

/**
 * Wandelt eine Dezimalzahl mit Punkt („12.34“) in die kleinste Einheit um, ohne Fließkomma. Anders als beim Eintippen
 * wird kaufmännisch gerundet, wenn die Währung weniger Nachkommastellen hat; so liest der Import Beträge anderer Apps.
 * @param {string} text
 * @param {string} code
 * @returns {number}
 */
export function betragAusDezimal(text, code) {
  const treffer = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!treffer) throw new GeldFehler('Der Betrag ist keine gültige Zahl.');
  const ganz = (treffer[1] ?? '').replace(/^0+/, '');
  if (ganz.length > HOECHSTENS_GANZE_STELLEN) throw new GeldFehler('Der Betrag ist zu groß.');
  const stellen = nachkommastellen(code);
  const bruch = (treffer[2] ?? '').padEnd(stellen + 1, '0');
  return Number(`${ganz}${bruch.slice(0, stellen)}` || '0') + (Number(bruch[stellen]) >= 5 ? 1 : 0);
}

/**
 * @param {string} text
 */
function ohneTausenderpunkte(text) {
  if (!text.includes('.')) return text;
  if (!/^\d{1,3}(\.\d{3})+$/.test(text)) throw new GeldFehler('Der Betrag ist keine gültige Zahl.');
  return text.replace(/\./g, '');
}

/**
 * Zerlegt einen Betrag in Vorzeichen, ganze Einheiten und Nachkommastellen als Text, ohne Fließkomma.
 * @param {number} betrag
 * @param {string} code
 */
function zerlegen(betrag, code) {
  const stellen = nachkommastellen(code);
  const ziffern = String(Math.abs(betrag)).padStart(stellen + 1, '0');
  return {
    vorzeichen: betrag < 0 ? '-' : '',
    ganz: ziffern.slice(0, ziffern.length - stellen),
    bruch: stellen === 0 ? '' : ziffern.slice(ziffern.length - stellen),
  };
}

/**
 * Betrag zum Anzeigen, z. B. „1.234,56 €“.
 * @param {number} betrag in der kleinsten Einheit
 * @param {string} code
 */
export function betragAnzeigen(betrag, code) {
  const { vorzeichen, ganz, bruch } = zerlegen(betrag, code);
  const format = new Intl.NumberFormat('de-DE', { style: 'currency', currency: code });
  return format.format(/** @type {Intl.StringNumericLiteral} */ (`${vorzeichen}${ganz}${bruch ? `.${bruch}` : ''}`));
}

/**
 * Betrag für ein Eingabefeld, z. B. „1234,56“; `betragLesen` liest ihn wieder genau so.
 * @param {number} betrag
 * @param {string} code
 */
export function betragAlsEingabe(betrag, code) {
  const { vorzeichen, ganz, bruch } = zerlegen(betrag, code);
  return `${vorzeichen}${ganz}${bruch ? `,${bruch}` : ''}`;
}

/** Mehr Stellen hat kein Kurs einer Zentralbank; mehr wäre nur Scheingenauigkeit. */
const HOECHSTENS_KURSSTELLEN = 15;

/**
 * Prüft einen Kurs als Text („36.608“) und zerlegt ihn in ganze Zahl und Stellen hinter dem Punkt.
 * @param {string} kurs
 */
function kursZerlegen(kurs) {
  const treffer = /^(\d+)(?:\.(\d+))?$/.exec(kurs);
  if (!treffer) throw new GeldFehler(`Der Kurs „${kurs}“ ist ungültig.`);
  const bruch = treffer[2] ?? '';
  const ziffern = BigInt(`${treffer[1]}${bruch}`);
  if (ziffern === 0n) throw new GeldFehler('Der Kurs muss größer als 0 sein.');
  return { ziffern, stellen: bruch.length };
}

/**
 * Bringt einen Kurs in die gespeicherte Form: Punkt als Dezimalzeichen, ohne überflüssige Nullen.
 * @param {string} ganz
 * @param {string} bruch
 */
function kursText(ganz, bruch) {
  const g = ganz.replace(/^0+/, '') || '0';
  const b = bruch.replace(/0+$/, '');
  if (`${g === '0' ? '' : g}${b}`.length > HOECHSTENS_KURSSTELLEN) throw new GeldFehler('Der Kurs hat zu viele Stellen.');
  const text = b ? `${g}.${b}` : g;
  if (/^[0.]+$/.test(text)) throw new GeldFehler('Der Kurs muss größer als 0 sein.');
  return text;
}

/**
 * Rechnet einen Betrag in die Basiswährung um, nur mit ganzen Zahlen, einmal kaufmännisch gerundet (R2).
 * `kurs` sagt, wie viele Einheiten von `waehrung` eine Einheit der Basiswährung kostet („1 EUR = 36,608 THB“).
 * @param {number} betrag in der kleinsten Einheit von `waehrung`
 * @param {string} waehrung
 * @param {string} kurs
 * @param {string} basis
 * @returns {number} in der kleinsten Einheit von `basis`
 */
export function umrechnen(betrag, waehrung, kurs, basis) {
  const { ziffern, stellen } = kursZerlegen(kurs);
  const zaehler = BigInt(betrag) * 10n ** BigInt(nachkommastellen(basis) + stellen);
  const nenner = ziffern * 10n ** BigInt(nachkommastellen(waehrung));
  const ganz = zaehler / nenner;
  const ergebnis = 2n * (zaehler % nenner) >= nenner ? ganz + 1n : ganz;
  if (ergebnis > BigInt(Number.MAX_SAFE_INTEGER)) throw new GeldFehler('Der Betrag ist umgerechnet zu groß.');
  return Number(ergebnis);
}

/**
 * Liest einen eingetippten Kurs. Komma ist das Dezimalzeichen; ein einzelner Punkt ohne Komma auch,
 * weil Banken Kurse so angeben („36.608“). Mehrere Punkte oder Punkte vor einem Komma trennen Tausender.
 * @param {string} text
 * @returns {string} Kurs in der gespeicherten Form, z. B. „36.608“
 */
export function kursLesen(text) {
  const t = text.replace(/[\s\u00a0\u202f]/g, '');
  if (t === '') throw new GeldFehler('Der Kurs fehlt.');
  if (!/^[\d.,]+$/.test(t)) throw new GeldFehler('Der Kurs ist keine gültige Zahl.');
  let ganz = t;
  let bruch = '';
  if (t.includes(',')) {
    const teile = t.split(',');
    if (teile.length !== 2) throw new GeldFehler('Der Kurs ist keine gültige Zahl.');
    ganz = teile[0] ?? '';
    bruch = teile[1] ?? '';
    if (ganz.includes('.')) {
      if (!/^\d{1,3}(\.\d{3})+$/.test(ganz)) throw new GeldFehler('Der Kurs ist keine gültige Zahl.');
      ganz = ganz.replace(/\./g, '');
    }
  } else if (t.includes('.')) {
    const teile = t.split('.');
    if (teile.length === 2) {
      ganz = teile[0] ?? '';
      bruch = teile[1] ?? '';
    } else if (/^\d{1,3}(\.\d{3})+$/.test(t)) {
      ganz = t.replace(/\./g, '');
    } else {
      throw new GeldFehler('Der Kurs ist keine gültige Zahl.');
    }
  }
  if (!/^\d*$/.test(ganz) || !/^\d*$/.test(bruch) || (ganz === '' && bruch === '')) {
    throw new GeldFehler('Der Kurs ist keine gültige Zahl.');
  }
  return kursText(ganz, bruch);
}

/**
 * Macht aus einer Zahl der Kurs-API einen genauen Kurs-Text. JSON liefert Zahlen; ihre kürzeste
 * Schreibweise ist genau die Zahl, die der Dienst geschickt hat. Sehr kleine Zahlen schreibt JavaScript mit „e-“.
 * @param {number} zahl
 * @returns {string}
 */
export function kursAusZahl(zahl) {
  if (!Number.isFinite(zahl) || zahl <= 0) throw new GeldFehler('Der Kurs ist unbrauchbar.');
  const treffer = /^(\d+)(?:\.(\d+))?(?:e-(\d+))?$/.exec(String(zahl));
  if (!treffer) throw new GeldFehler('Der Kurs ist unbrauchbar.');
  const ziffern = `${treffer[1]}${treffer[2] ?? ''}`;
  const verschiebung = (treffer[2] ?? '').length + Number(treffer[3] ?? '0');
  const aufgefuellt = ziffern.padStart(verschiebung + 1, '0');
  return kursText(aufgefuellt.slice(0, aufgefuellt.length - verschiebung), aufgefuellt.slice(aufgefuellt.length - verschiebung));
}

/**
 * Kurs zum Anzeigen mit deutschen Zeichen und allen Stellen, z. B. „27.000“ oder „36,608“.
 * @param {string} kurs
 */
export function kursAnzeigen(kurs) {
  kursZerlegen(kurs);
  const format = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 20 });
  return format.format(/** @type {Intl.StringNumericLiteral} */ (kurs));
}
