// @ts-check
/**
 * Zugriff auf das private Daten-Repository über die Contents-API von GitHub (8b). Kennt nur Dateien, keinen Inhalt:
 * Verschlüsselt wird vorher, hier kommt nur Verschlüsseltes vorbei.
 */

/**
 * Wie `fetch`; Tests ersetzen es.
 * @typedef {(url: string, optionen: RequestInit) => Promise<Response>} Abrufen
 */

/** @typedef {{ eigentuemer: string, repo: string, token: string }} Zugang */

const DIENST = 'https://api.github.com';
/** Reichlich, weil unterwegs auch das Hochladen langsam ist. */
const ZEITLIMIT_MS = 30_000;

/** Fehler beim Abgleich, mit Meldung für die Oberfläche. Enthält nie das Token. */
export class AbgleichsFehler extends Error {
  /**
   * @param {string} meldung
   * @param {{ vorlaeufig?: boolean, fruehestens?: number, beheben?: 'zugang' | 'passphrase' | null }} [art] `vorlaeufig`: Geht wahrscheinlich von selbst vorbei,
   *   ein späterer Versuch lohnt sich. `fruehestens`: Zeitpunkt in ms, vor dem GitHub keinen Versuch möchte.
   *   `beheben`: was der Nutzer neu eingeben muss, damit es wieder geht.
   */
  constructor(meldung, { vorlaeufig = false, fruehestens = 0, beheben = null } = {}) {
    super(meldung);
    this.name = 'AbgleichsFehler';
    this.vorlaeufig = vorlaeufig;
    this.fruehestens = fruehestens;
    this.beheben = beheben;
  }
}

/** Ein anderes Gerät war schneller: Stand neu holen und noch einmal versuchen. */
export class KonfliktFehler extends Error {}

/** Dateien im Hauptordner eines Repositorys. */
export class Datenlager {
  /**
   * @param {Zugang} zugang
   * @param {Abrufen} abrufen
   */
  constructor(zugang, abrufen) {
    /** @private */
    this.token = zugang.token;
    /** @private */
    this.basis = `${DIENST}/repos/${encodeURIComponent(zugang.eigentuemer)}/${encodeURIComponent(zugang.repo)}`;
    /** @private */
    this.abrufen = abrufen;
  }

  /** Prüft, dass es das Repository gibt, das Token hineindarf und es privat ist. */
  async pruefen() {
    if (!(await this.vorhanden())) throw nichtGefunden();
  }

  /**
   * @returns {Promise<Map<string, string>>} Name und `sha` jeder Datei
   */
  async auflisten() {
    const antwort = await this.anfrage('GET', '/contents/');
    if (antwort.status === 404) {
      // Ein leeres Repository meldet GitHub genauso wie eines, in das das Token nicht hineindarf.
      if (await this.vorhanden()) return new Map();
      throw nichtGefunden();
    }
    const liste = alsJson(antwort);
    if (!Array.isArray(liste)) throw unbrauchbar();
    /** @type {Map<string, string>} */
    const dateien = new Map();
    for (const d of liste) if (d?.type === 'file' && typeof d.name === 'string' && typeof d.sha === 'string') dateien.set(d.name, d.sha);
    return dateien;
  }

  /**
   * @param {string} name
   * @returns {Promise<string | null>} null, wenn es die Datei nicht mehr gibt
   */
  async lesen(name) {
    // „raw“ liefert Dateien bis 100 MB, die übliche Antwort nur bis 1 MB.
    const antwort = await this.anfrage('GET', `/contents/${encodeURIComponent(name)}`, { accept: 'application/vnd.github.raw+json' });
    if (antwort.status === 404) return null;
    pruefeStatus(antwort);
    return antwort.text;
  }

  /**
   * @param {string} name
   * @param {string} text nur ASCII, wie es die Verschlüsselung liefert
   * @param {string | undefined} sha der Fassung, die ersetzt wird; ohne, wenn die Datei neu ist
   * @returns {Promise<string>} neue `sha`
   */
  async schreiben(name, text, sha) {
    const body = JSON.stringify({ message: 'Abgleich', content: btoa(text), sha });
    const antwort = await this.anfrage('PUT', `/contents/${encodeURIComponent(name)}`, { body });
    if (antwort.status === 409 || antwort.status === 422) throw new KonfliktFehler();
    const inhalt = alsJson(antwort);
    if (typeof inhalt?.content?.sha !== 'string') throw unbrauchbar();
    return inhalt.content.sha;
  }

  /** @private @returns {Promise<boolean>} */
  async vorhanden() {
    const antwort = await this.anfrage('GET', '');
    if (antwort.status === 404) return false;
    if (alsJson(antwort)?.private !== true) {
      throw new AbgleichsFehler('Dieses Repository ist öffentlich. Für die Reisedaten bitte ein privates anlegen und eintragen.', { beheben: 'zugang' });
    }
    return true;
  }

  /**
   * @private
   * @param {'GET' | 'PUT'} methode
   * @param {string} pfad
   * @param {{ accept?: string, body?: string }} [optionen]
   * @returns {Promise<Antwort>}
   */
  async anfrage(methode, pfad, { accept = 'application/vnd.github+json', body } = {}) {
    try {
      const antwort = await this.abrufen(this.basis + pfad, {
        method: methode,
        headers: { Accept: accept, Authorization: `Bearer ${this.token}` },
        // Sonst liefert der Browser bis zu eine Minute lang den alten Stand aus seinem Zwischenspeicher.
        cache: 'no-store',
        credentials: 'omit',
        signal: AbortSignal.timeout(ZEITLIMIT_MS),
        ...(body === undefined ? {} : { body }),
      });
      return { status: antwort.status, ok: antwort.ok, kopf: antwort.headers, text: await antwort.text() };
    } catch (fehler) {
      if (fehler instanceof DOMException && (fehler.name === 'TimeoutError' || fehler.name === 'AbortError')) {
        throw new AbgleichsFehler('GitHub antwortet nicht. Die App versucht es später noch einmal.', { vorlaeufig: true });
      }
      // fetch meldet fehlendes Netz als TypeError.
      if (fehler instanceof TypeError) {
        throw new AbgleichsFehler('Keine Verbindung zu GitHub. Der Abgleich holt das nach, sobald wieder Netz da ist.', { vorlaeufig: true });
      }
      throw fehler;
    }
  }
}

/** @typedef {{ status: number, ok: boolean, kopf: Headers, text: string }} Antwort */

/**
 * @param {Antwort} antwort
 * @returns {any}
 */
function alsJson(antwort) {
  pruefeStatus(antwort);
  try {
    return JSON.parse(antwort.text);
  } catch {
    throw unbrauchbar();
  }
}

/** @param {Antwort} antwort */
function pruefeStatus({ status, ok, kopf, text }) {
  if (ok) return;
  if (status === 401) throw new AbgleichsFehler('Das Token ist ungültig oder abgelaufen. Bitte ein neues eintragen.', { beheben: 'zugang' });
  if (status === 404) throw nichtGefunden();
  const aufgebraucht = kopf.get('x-ratelimit-remaining') === '0';
  if (status === 429 || (status === 403 && (aufgebraucht || /rate limit/i.test(text)))) {
    const frei = aufgebraucht ? Number(kopf.get('x-ratelimit-reset')) * 1000 : 0;
    throw new AbgleichsFehler('GitHub meldet zu viele Anfragen. Die App versucht es später noch einmal.', {
      vorlaeufig: true,
      fruehestens: Number.isFinite(frei) ? frei : 0,
    });
  }
  if (status === 403) {
    throw new AbgleichsFehler('Das Token darf das nicht. Es braucht für das Daten-Repository das Recht „Contents: Read and write“.', { beheben: 'zugang' });
  }
  if (status >= 500) throw new AbgleichsFehler('GitHub hat gerade eine Störung. Die App versucht es später noch einmal.', { vorlaeufig: true });
  // Beim Lesen kommt 409, während GitHub ein neues Repository noch anlegt.
  if (status === 409) throw new KonfliktFehler();
  throw new AbgleichsFehler(`GitHub hat unerwartet geantwortet (Status ${status}).`);
}

function nichtGefunden() {
  return new AbgleichsFehler('Das Daten-Repository wurde nicht gefunden, oder das Token gilt nicht dafür.', { beheben: 'zugang' });
}

function unbrauchbar() {
  return new AbgleichsFehler('Die Antwort von GitHub ist unbrauchbar.');
}
