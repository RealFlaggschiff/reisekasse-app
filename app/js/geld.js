// @ts-check
/**
 * Währungen und Geldbeträge. Beträge sind ganze Zahlen in der kleinsten Einheit der Währung (R1).
 */

/** Diese Währungen stehen in Auswahllisten oben. */
const HAEUFIG = ['EUR', 'USD', 'CHF', 'GBP'];

/**
 * Alle Währungen, die der Browser kennt, mit deutschem Namen. Häufige zuerst, dann nach Code.
 * @returns {{ code: string, name: string }[]}
 */
export function waehrungen() {
  const namen = new Intl.DisplayNames(['de'], { type: 'currency' });
  const alle = Intl.supportedValuesOf('currency');
  const rest = alle.filter((c) => !HAEUFIG.includes(c)).sort();
  return [...HAEUFIG.filter((c) => alle.includes(c)), ...rest].map((code) => ({ code, name: namen.of(code) ?? code }));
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
