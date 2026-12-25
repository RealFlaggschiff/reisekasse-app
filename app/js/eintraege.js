// @ts-check
/**
 * Gespeicherte Einträge (Personen, Reisen, Buchungen) mit gemeinsamem Kopf für den späteren Abgleich (R8).
 * Einträge werden nie verändert, sondern als neue Fassung erzeugt.
 */

/**
 * Felder, die jeder Eintrag hat.
 * @typedef {object} Kopf
 * @property {string} id UUID.
 * @property {string} createdAt Anlagezeit als ISO-Text in UTC.
 * @property {string} updatedAt Zeit der letzten Änderung als ISO-Text in UTC; beim Abgleich gewinnt die neueste.
 * @property {string} deviceId Gerät, das zuletzt geändert hat.
 * @property {boolean} deleted Löschmarkierung: Der Eintrag bleibt leer stehen, damit der Abgleich ihn nicht zurückbringt.
 */

/** @typedef {Kopf & { name: string }} Person */

/**
 * Weitere Währung einer Reise neben der Basiswährung. `kurs` ist ein fester Kurs für die ganze Reise
 * („1 EUR = 1.2 USD“, Dezimalzahl mit Punkt) oder leer; leer heißt: Tageskurs zum Datum der Ausgabe.
 * @typedef {{ code: string, kurs: string }} ReiseWaehrung
 */

/**
 * Gemeinsames Konto einiger Mitreisender (R14). `ein` sagt, ob es in dieser Reise zur Wahl steht.
 * `geaendert` ist der Zeitpunkt der letzten Änderung am Konto als ISO-Text in UTC: Haben zwei Geräte dieselbe Reise geändert, gilt
 * beim Abgleich das zuletzt geänderte Konto, auch wenn die Reise selbst woanders später geändert wurde.
 * @typedef {{ inhaber: string[], ein: boolean, geaendert?: string }} Konto
 */

/**
 * @typedef {Kopf & {
 *   name: string,
 *   basiswaehrung: string,
 *   personenIds: string[],
 *   waehrungen?: ReiseWaehrung[],
 *   abgeschlossen?: string,
 *   entfernt?: string[],
 *   konto?: Konto,
 * }} Reise
 * `personenIds` legt auch fest, wer bei Gleichstand den Restcent bekommt (R4). Ältere Reisen haben keine `waehrungen`.
 * `abgeschlossen` ist der Zeitpunkt des Abschlusses als ISO-Text in UTC (6a); fehlt, solange die Reise läuft.
 * `entfernt` nennt Personen (Kennung) und Währungen (Code), die jemand aus der Reise genommen hat: Fehlt etwas nur in einer von
 * zwei Fassungen, ist es sonst nicht von etwas zu unterscheiden, das auf dem anderen Gerät gerade erst dazukam.
 */

/**
 * Eine Ausgabe oder eine Zahlung (R7). Bei einer Zahlung überweist `bezahltVon` an die Person in `fuerPersonen`; ging sie an das
 * gemeinsame Konto, stehen dort alle seine Inhaber.
 * @typedef {Kopf & {
 *   reiseId: string,
 *   art: 'ausgabe' | 'zahlung',
 *   datum: string,
 *   zeit?: string,
 *   beschreibung: string,
 *   betrag: number,
 *   waehrung: string,
 *   kurs: string,
 *   betragBasis: number,
 *   bezahltVon: string,
 *   konto?: string[],
 *   fuerPersonen: string[],
 *   kategorie?: string,
 *   kategorieVonHand?: boolean,
 * }} Buchung
 * `konto` nennt die Inhaber des gemeinsamen Kontos, wenn es bezahlt hat (R14); `bezahltVon` ist dann der erste von ihnen. Die Inhaber
 * stehen in der Buchung, damit eine spätere Änderung am Konto keine alten Salden verschiebt.
 * Nur Ausgaben haben `kategorie` (Kennung aus `kategorien.js`) und `kategorieVonHand` (selbst gewählt statt automatisch);
 * ältere Ausgaben haben beides nicht und zählen als „Sonstiges“.
 * `datum` ist ein Kalendertag `JJJJ-MM-TT`, `zeit` die Uhrzeit `SS:MM` oder leer; ältere Buchungen haben kein `zeit`. `betrag` ist in der kleinsten Einheit von `waehrung`,
 * `betragBasis` in der Basiswährung der Reise. `kurs` ist eine Dezimalzahl als Text mit Punkt und sagt,
 * wie viele Einheiten von `waehrung` eine Einheit der Basiswährung kostet („1 EUR = 36.608 THB“); in der Basiswährung „1“ (R2, R3).
 */

/**
 * Uhr und Zufall, von außen übergeben, damit Tests sie ersetzen können.
 * @typedef {object} Umgebung
 * @property {() => Date} jetzt
 * @property {() => string} neueId
 */

const KOPFFELDER = ['id', 'createdAt', 'updatedAt', 'deviceId', 'deleted'];

/**
 * @template {object} T
 * @param {T} felder
 * @param {Umgebung} umgebung
 * @param {string} geraetId
 * @returns {Kopf & T}
 */
export function neuerEintrag(felder, umgebung, geraetId) {
  const zeit = umgebung.jetzt().toISOString();
  return { id: umgebung.neueId(), createdAt: zeit, updatedAt: zeit, deviceId: geraetId, deleted: false, ...felder };
}

/**
 * Neue Fassung eines Eintrags mit geänderten Feldern. Kopffelder lassen sich so nicht ändern.
 * @template {Kopf} T
 * @param {T} eintrag
 * @param {Partial<Omit<T, keyof Kopf>>} aenderungen
 * @param {Umgebung} umgebung
 * @param {string} geraetId
 * @returns {T}
 */
export function geaendert(eintrag, aenderungen, umgebung, geraetId) {
  const erlaubt = Object.fromEntries(Object.entries(aenderungen).filter(([feld]) => !KOPFFELDER.includes(feld)));
  return { ...eintrag, ...erlaubt, updatedAt: aenderungszeit(eintrag, umgebung), deviceId: geraetId };
}

/**
 * @template {Kopf} T
 * @param {T} eintrag
 * @param {Umgebung} umgebung
 * @param {string} geraetId
 * @returns {T}
 */
export function geloescht(eintrag, umgebung, geraetId) {
  return { ...eintrag, deleted: true, updatedAt: aenderungszeit(eintrag, umgebung), deviceId: geraetId };
}

/** ISO 4217 für „keine Währung“; steht in leeren Markierungen, weil auch ältere Versionen der App dort einen Code erwarten. */
const KEINE_WAEHRUNG = 'XXX';

/**
 * Was von einer gelöschten Reise bleibt: nur die Markierung, ohne Inhalt. Die Fassung bleibt dieselbe, so kommen alle Geräte auf
 * dasselbe Ergebnis. Auch die Anlagezeit fällt weg: Bei importierten Reisen ist sie der Beginn der Reise.
 * @param {Reise} reise
 * @returns {Reise}
 */
export function reiseGeleert({ id, updatedAt, deviceId }) {
  return { id, createdAt: updatedAt, updatedAt, deviceId, deleted: true, name: '', basiswaehrung: KEINE_WAEHRUNG, personenIds: [] };
}

/**
 * Was von einer gelöschten Buchung bleibt, siehe `reiseGeleert`.
 * @param {Buchung} buchung
 * @returns {Buchung}
 */
export function buchungGeleert({ id, updatedAt, deviceId, reiseId }) {
  return {
    id, createdAt: updatedAt, updatedAt, deviceId, deleted: true, reiseId,
    art: 'ausgabe', datum: '1970-01-01', beschreibung: '', betrag: 0, waehrung: KEINE_WAEHRUNG, kurs: '1', betragBasis: 0, bezahltVon: '', fuerPersonen: [],
  };
}

/**
 * Hebt die Löschmarkierung auf (Rückgängig, 6b); der Inhalt bleibt, wie er vor dem Löschen war.
 * @template {Kopf} T
 * @param {T} eintrag
 * @param {Umgebung} umgebung
 * @param {string} geraetId
 * @returns {T}
 */
export function wiederhergestellt(eintrag, umgebung, geraetId) {
  return { ...eintrag, deleted: false, updatedAt: aenderungszeit(eintrag, umgebung), deviceId: geraetId };
}

/**
 * Zeitpunkt einer neuen Fassung, immer nach dem der bisherigen. Geht die Uhr dieses Geräts nach, wäre die Änderung sonst
 * „älter“ als die Fassung, die sie ersetzt, und ginge beim Abgleich still verloren.
 * @param {Kopf} bisher
 * @param {Umgebung} umgebung
 */
function aenderungszeit(bisher, umgebung) {
  return new Date(Math.max(umgebung.jetzt().getTime(), Date.parse(bisher.updatedAt) + 1)).toISOString();
}

const ISO_ZEIT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const KALENDERTAG = /^\d{4}-\d{2}-\d{2}$/;
const UHRZEIT_ODER_LEER = /^(([01]\d|2[0-3]):[0-5]\d)?$/;
const WAEHRUNG = /^[A-Z]{3}$/;
const DEZIMAL = /^\d+(\.\d+)?$/;
/** Nur das Format; eine Kennung, die erst eine spätere Fassung der App kennt, bleibt gültig und zählt als „Sonstiges“. */
const KATEGORIE = /^[a-z]+$/;

/** @param {unknown} wert @returns {wert is Record<string, unknown>} */
function istObjekt(wert) {
  return typeof wert === 'object' && wert !== null;
}

/** @param {unknown} wert */
function istText(wert) {
  return typeof wert === 'string';
}

/** @param {unknown} wert @returns {wert is string[]} */
function istTextliste(wert) {
  return Array.isArray(wert) && wert.every(istText);
}

/** @param {Record<string, unknown>} o */
function hatKopf(o) {
  return (
    istText(o.id) &&
    o.id !== '' &&
    istText(o.createdAt) &&
    ISO_ZEIT.test(String(o.createdAt)) &&
    istText(o.updatedAt) &&
    ISO_ZEIT.test(String(o.updatedAt)) &&
    istText(o.deviceId) &&
    typeof o.deleted === 'boolean'
  );
}

/** @param {unknown} o @returns {o is Person} */
export function istPerson(o) {
  return istObjekt(o) && hatKopf(o) && istText(o.name);
}

/** @param {unknown} wert */
function istReiseWaehrung(wert) {
  return istObjekt(wert) && istText(wert.code) && WAEHRUNG.test(String(wert.code)) && istText(wert.kurs) && (wert.kurs === '' || DEZIMAL.test(String(wert.kurs)));
}

/** @param {unknown} wert */
function istKonto(wert) {
  return (
    istObjekt(wert) &&
    istTextliste(wert.inhaber) &&
    typeof wert.ein === 'boolean' &&
    (wert.geaendert === undefined || (istText(wert.geaendert) && ISO_ZEIT.test(String(wert.geaendert))))
  );
}

/** @param {unknown} o @returns {o is Reise} */
export function istReise(o) {
  return (
    istObjekt(o) &&
    hatKopf(o) &&
    istText(o.name) &&
    istText(o.basiswaehrung) &&
    WAEHRUNG.test(String(o.basiswaehrung)) &&
    istTextliste(o.personenIds) &&
    (o.waehrungen === undefined || (Array.isArray(o.waehrungen) && o.waehrungen.every(istReiseWaehrung))) &&
    (o.abgeschlossen === undefined || (istText(o.abgeschlossen) && ISO_ZEIT.test(String(o.abgeschlossen)))) &&
    (o.entfernt === undefined || istTextliste(o.entfernt)) &&
    (o.konto === undefined || istKonto(o.konto))
  );
}

/** @param {unknown} o @returns {o is Buchung} */
export function istBuchung(o) {
  return (
    istObjekt(o) &&
    hatKopf(o) &&
    istText(o.reiseId) &&
    (o.art === 'ausgabe' || o.art === 'zahlung') &&
    istText(o.datum) &&
    KALENDERTAG.test(String(o.datum)) &&
    (o.zeit === undefined || (istText(o.zeit) && UHRZEIT_ODER_LEER.test(String(o.zeit)))) &&
    istText(o.beschreibung) &&
    Number.isSafeInteger(o.betrag) &&
    istText(o.waehrung) &&
    WAEHRUNG.test(String(o.waehrung)) &&
    istText(o.kurs) &&
    DEZIMAL.test(String(o.kurs)) &&
    Number.isSafeInteger(o.betragBasis) &&
    istText(o.bezahltVon) &&
    (o.konto === undefined || istTextliste(o.konto)) &&
    istTextliste(o.fuerPersonen) &&
    (o.kategorie === undefined || (istText(o.kategorie) && KATEGORIE.test(String(o.kategorie)))) &&
    (o.kategorieVonHand === undefined || typeof o.kategorieVonHand === 'boolean')
  );
}
