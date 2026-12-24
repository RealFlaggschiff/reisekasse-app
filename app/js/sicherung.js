// @ts-check
/**
 * Inhalt einer Sicherung (4f): alle Reisen, Personen und Buchungen als JSON. Verschlüsselt wird er in `verschluesselung.js`;
 * unverschlüsselt gibt es ihn nur noch in alten Dateien und beim Abgleich vor dem Verschlüsseln.
 * Geräte-Einstellungen gehören nicht hinein. Eingelesen wird wie beim späteren Abgleich nach `id`, die neuere Fassung gewinnt.
 */
import { heute } from './datum.js';
import { istBuchung, istPerson, istReise } from './eintraege.js';

/** @typedef {import('./eintraege.js').Person} Person */
/** @typedef {import('./eintraege.js').Reise} Reise */
/** @typedef {import('./eintraege.js').Buchung} Buchung */

/**
 * @typedef {object} Sicherung
 * @property {'reisekasse-sicherung'} format
 * @property {number} version Fassung des Formats; eine neuere als `VERSION` kann diese App nicht lesen.
 * @property {string} erstellt Zeitpunkt als ISO-Text in UTC.
 * @property {Person[]} personen
 * @property {Reise[]} reisen
 * @property {Buchung[]} buchungen
 */

const FORMAT = 'reisekasse-sicherung';
const VERSION = 1;
/** Größer wird eine Sicherung auch nach Jahren nicht; alles darüber ist sicher keine. */
const HOECHSTENS_ZEICHEN = 50_000_000;

/** Fehler beim Lesen einer Sicherung, mit Meldung für die Oberfläche. */
export class SicherungsFehler extends Error {
  /** @param {string} meldung */
  constructor(meldung) {
    super(meldung);
    this.name = 'SicherungsFehler';
  }
}

/**
 * @param {{ personen: Person[], reisen: Reise[], buchungen: Buchung[] }} daten
 * @param {Date} jetzt
 * @returns {Sicherung}
 */
export function sicherungErstellen(daten, jetzt) {
  return { format: FORMAT, version: VERSION, erstellt: jetzt.toISOString(), personen: daten.personen, reisen: daten.reisen, buchungen: daten.buchungen };
}

/** @param {Date} jetzt */
export function sicherungDateiname(jetzt) {
  return `reisekasse-sicherung-${heute(jetzt)}.json`;
}

/**
 * Liest und prüft eine Sicherung. Ist auch nur ein Eintrag ungültig, wird die ganze Datei abgelehnt,
 * damit nie eine halbe Sicherung übernommen wird.
 * @param {string} text
 * @param {string} [wort] Was es für den Nutzer ist, für die Meldungen; ein weibliches Hauptwort.
 * @returns {Sicherung}
 */
export function sicherungLesen(text, wort = 'Sicherung') {
  if (text.length > HOECHSTENS_ZEICHEN) throw new SicherungsFehler('Die Datei ist zu groß für eine Sicherung der Reisekasse.');
  const keine = () => new SicherungsFehler('Diese Datei ist keine Sicherung der Reisekasse.');
  /** @type {unknown} */
  let inhalt;
  try {
    inhalt = JSON.parse(text);
  } catch {
    throw keine();
  }
  if (typeof inhalt !== 'object' || inhalt === null || Array.isArray(inhalt)) throw keine();
  const s = /** @type {Record<string, unknown>} */ (inhalt);
  if (s.format !== FORMAT || !Number.isInteger(s.version) || Number(s.version) < 1) throw keine();
  if (typeof s.erstellt !== 'string' || Number.isNaN(Date.parse(s.erstellt))) throw keine();
  if (Number(s.version) > VERSION) {
    throw new SicherungsFehler(`Diese ${wort} stammt aus einer neueren Fassung der App. Bitte zuerst die App aktualisieren.`);
  }
  const { personen, reisen, buchungen } = s;
  if (!Array.isArray(personen) || !Array.isArray(reisen) || !Array.isArray(buchungen)) {
    throw new SicherungsFehler(`Die ${wort} ist beschädigt. Es wurde nichts übernommen.`);
  }
  const ungueltig =
    personen.filter((p) => !istPerson(p)).length + reisen.filter((r) => !istReise(r)).length + buchungen.filter((b) => !istBuchung(b)).length;
  if (ungueltig > 0) {
    const anzahl = ungueltig === 1 ? '1 Eintrag ist' : `${ungueltig} Einträge sind`;
    throw new SicherungsFehler(`Die ${wort} ist beschädigt: ${anzahl} ungültig. Es wurde nichts übernommen.`);
  }
  return { format: FORMAT, version: Number(s.version), erstellt: s.erstellt, personen, reisen, buchungen };
}

/**
 * Ist `a` eine neuere Fassung als `b`? Das spätere `updatedAt` gewinnt, bei Gleichstand die größere Gerätekennung,
 * damit alle Geräte gleich entscheiden. Dieselbe Fassung ist nicht neuer.
 * @param {{ updatedAt: string, deviceId: string }} a
 * @param {{ updatedAt: string, deviceId: string }} b
 */
export function neuerAls(a, b) {
  const zeitA = Date.parse(a.updatedAt);
  const zeitB = Date.parse(b.updatedAt);
  if (zeitA !== zeitB) return zeitA > zeitB;
  return a.deviceId > b.deviceId;
}
