// @ts-check
/**
 * Verschlüsselung für den Abgleich (8a) und die Sicherung (10a), nur mit der Web Crypto API: Aus der Passphrase wird mit PBKDF2-SHA-256 ein
 * Schlüssel, der Inhalt wird mit AES-256-GCM verschlüsselt. Passphrase und Schlüssel verlassen das Gerät nie.
 */

/**
 * Zufällige Bytes; Tests ersetzen die Quelle. In der App immer `crypto.getRandomValues`.
 * @typedef {(anzahl: number) => Uint8Array} Zufall
 */

/**
 * Eine verschlüsselte Datei. `iv` und `daten` sind Base64, `daten` endet mit dem Prüfcode von AES-GCM.
 * @typedef {{ format: 'reisekasse-verschluesselt', version: number, iv: string, daten: string }} Verschluesselt
 */

/**
 * Liegt unverschlüsselt neben den Daten, damit jedes Gerät aus der Passphrase denselben Schlüssel ableitet.
 * @typedef {object} Metadatei
 * @property {'reisekasse-abgleich'} format
 * @property {number} version
 * @property {number} runden Runden von PBKDF2.
 * @property {string} salt Base64; macht den Schlüssel auch bei gleicher Passphrase einmalig.
 * @property {Verschluesselt} pruefung Bekannter Text, verschlüsselt: Daran fällt eine falsche Passphrase auf, bevor ein
 *   Gerät Daten hochlädt, die sonst niemand lesen kann.
 */

/**
 * Wozu eine Datei gehört. Der Zweck wird mitgeprüft, damit niemand eine Datei gegen eine andere austauschen kann.
 * @typedef {'pruefung' | 'stand' | 'sicherung'} Zweck
 */

/**
 * Was zum Verschlüsseln nötig ist: der Schlüssel und die Metadatei, aus der er sich mit der Passphrase wieder ableiten lässt.
 * @typedef {{ metadatei: Metadatei, schluessel: CryptoKey }} Schluesselbund
 */

const FORMAT = 'reisekasse-verschluesselt';
const FORMAT_METADATEI = 'reisekasse-abgleich';
const FORMAT_SICHERUNG = 'reisekasse-sicherung-verschluesselt';
/** Größer wird eine Sicherung auch nach Jahren nicht; so bleibt eine falsch gewählte Datei ungelesen. */
const HOECHSTENS_ZEICHEN_SICHERUNG = 70_000_000;
/** Fassung aller drei Formate; neuere kann diese App nicht lesen. */
const VERSION = 1;
const RUNDEN = 600_000;
/** Mehr Runden ließen ein Handy minutenlang rechnen; so etwas steht nur in einer manipulierten Datei. */
const HOECHSTENS_RUNDEN = 10_000_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const PRUEFCODE_BYTES = 16;
const MINDESTENS_PASSPHRASE = 12;
const PRUEFTEXT = 'Reisekasse';
const SICHERUNG_BESCHAEDIGT = 'Die Sicherung ist beschädigt. Es wurde nichts übernommen.';

/** Fehler bei Passphrase oder Datei, mit Meldung für die Oberfläche. Enthält nie Passphrase, Schlüssel oder Inhalt. */
export class VerschluesselungsFehler extends Error {
  /** @param {string} meldung */
  constructor(meldung) {
    super(meldung);
    this.name = 'VerschluesselungsFehler';
  }
}

/**
 * Neue Metadatei mit eigenem Salt, vom ersten Gerät.
 * @param {string} passphrase
 * @param {Zufall} zufall
 * @returns {Promise<Schluesselbund>}
 */
export async function metadateiAnlegen(passphrase, zufall) {
  if ([...bereinigt(passphrase)].length < MINDESTENS_PASSPHRASE) {
    throw new VerschluesselungsFehler(`Die Passphrase braucht mindestens ${MINDESTENS_PASSPHRASE} Zeichen, am besten mehrere Wörter.`);
  }
  const salt = alsBase64(zufall(SALT_BYTES));
  const schluessel = await ableiten(passphrase, salt, RUNDEN);
  const pruefung = await inhaltVerschluesseln(PRUEFTEXT, 'pruefung', schluessel, zufall);
  return { metadatei: { format: FORMAT_METADATEI, version: VERSION, runden: RUNDEN, salt, pruefung }, schluessel };
}

/**
 * Liest und prüft eine Metadatei. Sie kommt von außen: Zu wenige Runden würden den Schutz der Passphrase schwächen.
 * @param {string} text
 * @returns {Metadatei}
 */
export function metadateiLesen(text) {
  const { version, runden, salt, pruefung } = umschlagLesen(text, FORMAT_METADATEI, 'Das ist keine Metadatei der Reisekasse.');
  const rundenGueltig = typeof runden === 'number' && Number.isInteger(runden) && runden >= RUNDEN && runden <= HOECHSTENS_RUNDEN;
  if (!rundenGueltig || typeof salt !== 'string' || (ausBase64(salt)?.length ?? 0) < SALT_BYTES || typeof pruefung !== 'object' || pruefung === null) {
    throw new VerschluesselungsFehler('Die Metadatei ist beschädigt.');
  }
  return { format: FORMAT_METADATEI, version, runden, salt, pruefung: verschluesseltLesen(JSON.stringify(pruefung)) };
}

/**
 * Schlüssel zu einer vorhandenen Metadatei, auf jedem weiteren Gerät. Dauert absichtlich spürbar lange.
 * @param {string} passphrase
 * @param {Metadatei} metadatei aus `metadateiLesen`
 * @returns {Promise<CryptoKey>}
 */
export async function schluesselAbleiten(passphrase, metadatei) {
  const schluessel = await ableiten(passphrase, metadatei.salt, metadatei.runden);
  const text = await inhaltEntschluesseln(metadatei.pruefung, 'pruefung', schluessel);
  if (text !== PRUEFTEXT) throw new VerschluesselungsFehler('Die Passphrase ist falsch. Bitte auch auf Groß- und Kleinschreibung achten.');
  return schluessel;
}

/**
 * Verschlüsselt einen Text zu einer Datei. Jeder Aufruf nimmt eine neue IV: Dieselbe zweimal würde den Schutz aufheben.
 * @param {string} text
 * @param {Zweck} zweck
 * @param {CryptoKey} schluessel
 * @param {Zufall} zufall
 * @returns {Promise<string>}
 */
export async function verschluesseln(text, zweck, schluessel, zufall) {
  return JSON.stringify(await inhaltVerschluesseln(text, zweck, schluessel, zufall));
}

/**
 * @param {string} datei
 * @param {Zweck} zweck
 * @param {CryptoKey} schluessel
 * @returns {Promise<string>}
 */
export async function entschluesseln(datei, zweck, schluessel) {
  const text = await inhaltEntschluesseln(verschluesseltLesen(datei), zweck, schluessel);
  // AES-GCM verrät nicht, ob der Schlüssel oder die Datei falsch ist.
  if (text === null) throw new VerschluesselungsFehler('Die Datei ist beschädigt oder mit einer anderen Passphrase verschlüsselt.');
  return text;
}

/**
 * Verschlüsselt eine Sicherung zu einer einzigen Datei. Die Metadatei liegt darin, damit auf einem neuen Gerät die
 * Passphrase genügt.
 * @param {string} text
 * @param {Schluesselbund} bund
 * @param {Zufall} zufall
 * @returns {Promise<string>}
 */
export async function sicherungsdateiErstellen(text, { metadatei, schluessel }, zufall) {
  const inhalt = await inhaltVerschluesseln(text, 'sicherung', schluessel, zufall);
  return JSON.stringify({ format: FORMAT_SICHERUNG, version: VERSION, metadatei, inhalt });
}

/**
 * Zerlegt eine verschlüsselte Sicherung, ohne sie zu entschlüsseln.
 * @param {string} text
 * @returns {{ metadatei: Metadatei, inhalt: string } | null} null, wenn es keine ist; `inhalt` ist für `sicherungEntschluesseln`
 */
export function sicherungsdateiLesen(text) {
  if (text.length > HOECHSTENS_ZEICHEN_SICHERUNG || !istFormat(text, FORMAT_SICHERUNG)) return null;
  const { metadatei, inhalt } = umschlagLesen(text, FORMAT_SICHERUNG, SICHERUNG_BESCHAEDIGT);
  try {
    return { metadatei: metadateiLesen(JSON.stringify(metadatei ?? null)), inhalt: JSON.stringify(verschluesseltLesen(JSON.stringify(inhalt ?? null))) };
  } catch (fehler) {
    if (fehler instanceof VerschluesselungsFehler) throw new VerschluesselungsFehler(SICHERUNG_BESCHAEDIGT);
    throw fehler;
  }
}

/**
 * @param {string} inhalt aus `sicherungsdateiLesen`
 * @param {CryptoKey} schluessel passt schon zur Metadatei der Datei
 * @returns {Promise<string>}
 */
export async function sicherungEntschluesseln(inhalt, schluessel) {
  const text = await inhaltEntschluesseln(verschluesseltLesen(inhalt), 'sicherung', schluessel);
  if (text === null) throw new VerschluesselungsFehler(SICHERUNG_BESCHAEDIGT);
  return text;
}

/**
 * @param {string} text
 * @param {string} format
 */
function istFormat(text, format) {
  /** @type {unknown} */
  let inhalt;
  try {
    inhalt = JSON.parse(text);
  } catch (fehler) {
    if (fehler instanceof SyntaxError) return false;
    throw fehler;
  }
  return typeof inhalt === 'object' && inhalt !== null && 'format' in inhalt && inhalt.format === format;
}

/**
 * Leerzeichen am Rand hängt mancher Tastaturvorschlag an, und „ä“ schreiben Geräte auf zwei Arten; beides soll nicht zählen.
 * @param {string} passphrase
 */
function bereinigt(passphrase) {
  return passphrase.normalize('NFC').trim();
}

/**
 * @param {string} passphrase
 * @param {string} salt Base64
 * @param {number} runden
 */
async function ableiten(passphrase, salt, runden) {
  const saltBytes = ausBase64(salt);
  if (!saltBytes) throw new VerschluesselungsFehler('Die Metadatei ist beschädigt.');
  const roh = await crypto.subtle.importKey('raw', new TextEncoder().encode(bereinigt(passphrase)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations: runden }, roh, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
}

/**
 * Angaben für AES-GCM. Format, Fassung und Zweck stehen nicht geheim, aber geprüft dabei.
 * @param {Uint8Array<ArrayBuffer>} iv
 * @param {Zweck} zweck
 */
function verfahren(iv, zweck) {
  return { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(`${FORMAT}|${VERSION}|${zweck}`), tagLength: PRUEFCODE_BYTES * 8 };
}

/**
 * @param {string} text
 * @param {Zweck} zweck
 * @param {CryptoKey} schluessel
 * @param {Zufall} zufall
 * @returns {Promise<Verschluesselt>}
 */
async function inhaltVerschluesseln(text, zweck, schluessel, zufall) {
  const iv = new Uint8Array(zufall(IV_BYTES));
  const daten = await crypto.subtle.encrypt(verfahren(iv, zweck), schluessel, new TextEncoder().encode(text));
  return { format: FORMAT, version: VERSION, iv: alsBase64(iv), daten: alsBase64(new Uint8Array(daten)) };
}

/**
 * @param {Verschluesselt} datei
 * @param {Zweck} zweck
 * @param {CryptoKey} schluessel
 * @returns {Promise<string | null>} null, wenn Schlüssel, Zweck oder Datei nicht passen
 */
async function inhaltEntschluesseln(datei, zweck, schluessel) {
  const iv = ausBase64(datei.iv);
  const daten = ausBase64(datei.daten);
  if (!iv || !daten) return null;
  try {
    const klartext = await crypto.subtle.decrypt(verfahren(iv, zweck), schluessel, daten);
    return new TextDecoder('utf-8', { ignoreBOM: true }).decode(klartext);
  } catch (fehler) {
    if (fehler instanceof DOMException && fehler.name === 'OperationError') return null;
    throw fehler;
  }
}

/**
 * @param {string} text
 * @returns {Verschluesselt}
 */
function verschluesseltLesen(text) {
  const { version, iv, daten } = umschlagLesen(text, FORMAT, 'Das ist keine verschlüsselte Datei der Reisekasse.');
  const gueltig = typeof iv === 'string' && typeof daten === 'string' && ausBase64(iv)?.length === IV_BYTES && (ausBase64(daten)?.length ?? 0) >= PRUEFCODE_BYTES;
  if (!gueltig) throw new VerschluesselungsFehler('Die verschlüsselte Datei ist beschädigt.');
  return { format: FORMAT, version, iv, daten };
}

/**
 * Prüft, was alle Formate gemeinsam haben: JSON, Format und Fassung.
 * @param {string} text
 * @param {string} format
 * @param {string} keine Meldung, wenn es etwas anderes ist
 * @returns {Record<string, unknown> & { version: number }}
 */
function umschlagLesen(text, format, keine) {
  /** @type {unknown} */
  let inhalt;
  try {
    inhalt = JSON.parse(text);
  } catch {
    throw new VerschluesselungsFehler(keine);
  }
  if (typeof inhalt !== 'object' || inhalt === null || !('format' in inhalt) || inhalt.format !== format) throw new VerschluesselungsFehler(keine);
  const version = 'version' in inhalt ? inhalt.version : undefined;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) throw new VerschluesselungsFehler(keine);
  if (version > VERSION) {
    throw new VerschluesselungsFehler('Diese Datei stammt aus einer neueren Fassung der App. Bitte zuerst die App aktualisieren.');
  }
  return { ...inhalt, version };
}

/** @param {Uint8Array} bytes */
function alsBase64(bytes) {
  // In Stücken: Als einzelne Argumente passen nicht beliebig viele Bytes in einen Aufruf.
  const stueck = 0x8000;
  let text = '';
  for (let i = 0; i < bytes.length; i += stueck) text += String.fromCharCode(...bytes.subarray(i, i + stueck));
  return btoa(text);
}

/**
 * @param {string} text
 * @returns {Uint8Array<ArrayBuffer> | null} null, wenn es kein Base64 ist
 */
function ausBase64(text) {
  try {
    return Uint8Array.from(atob(text), (z) => z.charCodeAt(0));
  } catch (fehler) {
    if (fehler instanceof DOMException && fehler.name === 'InvalidCharacterError') return null;
    throw fehler;
  }
}
