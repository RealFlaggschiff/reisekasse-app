// @ts-check
/**
 * Abgleich mehrerer Geräte über ein privates Daten-Repository (8b).
 *
 * Im Repository liegen die Metadatei und je Gerät eine verschlüsselte Datei mit allem, was dieses Gerät kennt. Jedes
 * Gerät schreibt nur seine eigene. Ein Abgleich liest, was sich bei den anderen geändert hat, führt es nach `id`
 * zusammen und lädt danach den eigenen Stand hoch. So hat jedes Gerät am Ende alles, egal wer wann online war.
 */
import { AbgleichsFehler, Datenlager, KonfliktFehler } from './github.js';
import { KassenFehler } from './kasse.js';
import { entschluesseln, metadateiAnlegen, metadateiLesen, schluesselAbleiten, verschluesseln, VerschluesselungsFehler } from './verschluesselung.js';

export { AbgleichsFehler };

/**
 * Was der Abgleich braucht; Tests ersetzen Netz, Uhr, Zufall und Wecker.
 * @typedef {object} Umfeld
 * @property {import('./kasse.js').Kasse} kasse
 * @property {import('./datenbank.js').Datenbank} db
 * @property {import('./github.js').Abrufen} abrufen
 * @property {() => Promise<import('./schluesselablage.js').Schluesselablage>} ablageOeffnen
 * @property {() => Date} jetzt
 * @property {import('./verschluesselung.js').Zufall} zufall
 * @property {(ms: number) => Promise<void>} pause
 * @property {(tun: () => void, ms: number) => () => void} spaeter Führt etwas später aus; das Ergebnis bricht es ab.
 * @property {() => void} beiNeuem Nach dem Übernehmen neuer Daten, zum Neuzeichnen.
 */

/**
 * Einstellungen des Abgleichs auf diesem Gerät. Das Token liegt nur hier, nie in Sicherung oder Protokoll.
 * @typedef {object} Einrichtung
 * @property {'abgleich'} schluessel
 * @property {string} eigentuemer
 * @property {string} repo
 * @property {string} token
 * @property {string} salt aus der Metadatei; dazu gehört der Schlüssel in der Schlüsselablage
 * @property {Record<string, string>} gesehen Je Datei die `sha` der Fassung, die schon übernommen ist.
 * @property {string} hochgeladen Prüfsumme des Stands in der eigenen Datei, leer vor dem ersten Hochladen.
 * @property {string | null} zuletzt Zeitpunkt des letzten vollständigen Abgleichs als ISO-Text.
 */

/**
 * @typedef {object} Zustand
 * @property {boolean} eingerichtet
 * @property {boolean} laeuft
 * @property {string | null} zuletzt
 * @property {string | null} fehler Warum der letzte Abgleich nicht geklappt hat.
 * @property {string[]} hinweise Was sich von einzelnen Geräten nicht übernehmen ließ.
 */

const METADATEI = 'reisekasse.json';
const GERAETEDATEI = /^geraet-[A-Za-z0-9-]+\.json$/;
/** So lange nach der letzten Änderung geht der Stand hoch; mehrere Änderungen kurz hintereinander gehen zusammen. */
const NACH_AENDERUNG_MS = 5_000;
const ERSTER_NEUVERSUCH_MS = 60_000;
const HOECHSTENS_NEUVERSUCH_MS = 30 * 60_000;
const VERSUCHE_BEI_KONFLIKT = 4;

/**
 * @param {Umfeld} umfeld
 * @returns {Promise<Abgleich>}
 */
export async function abgleichLaden(umfeld) {
  const einrichtung = (await umfeld.db.alle('einstellungen')).find(istEinrichtung);
  return new Abgleich(umfeld, einrichtung ?? null);
}

export class Abgleich {
  /**
   * @param {Umfeld} umfeld
   * @param {Einrichtung | null} einrichtung
   */
  constructor(umfeld, einrichtung) {
    /** @private */
    this.umfeld = umfeld;
    /** @private */
    this.einrichtung = einrichtung;
    /** @private @type {Promise<void> | null} */
    this.lauf = null;
    /** @private @type {AbgleichsFehler | null} */
    this.fehler = null;
    /** @private @type {string[]} */
    this.hinweise = [];
    /** @private */
    this.fehlversuche = 0;
    /** @private @type {(() => void) | null} */
    this.weckerAus = null;
    /** @private @type {Set<() => void>} */
    this.beobachter = new Set();
  }

  /** @returns {Zustand} */
  zustand() {
    return {
      eingerichtet: this.einrichtung !== null,
      laeuft: this.lauf !== null,
      zuletzt: this.einrichtung?.zuletzt ?? null,
      fehler: this.fehler?.message ?? null,
      hinweise: [...this.hinweise],
    };
  }

  /**
   * Ruft `melden` bei jeder Änderung des Zustands auf.
   * @param {() => void} melden
   * @returns {() => void} beendet das Beobachten
   */
  beobachten(melden) {
    this.beobachter.add(melden);
    return () => void this.beobachter.delete(melden);
  }

  /**
   * Richtet den Abgleich auf diesem Gerät ein. Das erste Gerät legt die Metadatei an, jedes weitere muss dieselbe
   * Passphrase nennen. Lädt noch keine Reisedaten hoch. Die Passphrase wird nirgends aufbewahrt.
   * @param {{ eigentuemer: string, repo: string, token: string, passphrase: string }} eingabe
   */
  async einrichten(eingabe) {
    const zugang = zugangPruefen(eingabe);
    const lager = new Datenlager(zugang, this.umfeld.abrufen);
    await lager.pruefen();
    const { salt, schluessel } = await this.beiKonfliktNochmal(() => this.schluesselFinden(lager, eingabe.passphrase));
    await (await this.umfeld.ablageOeffnen()).ablegen(salt, schluessel);
    /** @type {Einrichtung} */
    const einrichtung = { schluessel: 'abgleich', ...zugang, salt, gesehen: {}, hochgeladen: '', zuletzt: null };
    await this.umfeld.db.schreibe('einstellungen', einrichtung);
    this.einrichtung = einrichtung;
    this.fehler = null;
    this.hinweise = [];
    this.fehlversuche = 0;
    this.melden();
  }

  /**
   * Gleicht jetzt ab, z. B. auf Knopfdruck. Läuft schon ein Abgleich, wartet der Aufruf auf dessen Ende.
   * Ob es geklappt hat, steht danach im Zustand.
   * @returns {Promise<void>}
   */
  abgleichen() {
    if (!this.einrichtung) return Promise.resolve();
    if (!this.lauf) {
      this.lauf = this.durchfuehren(this.einrichtung);
      this.melden();
    }
    return this.lauf;
  }

  /**
   * Abgleich von selbst: beim Start, wieder im Netz, App wieder geöffnet. Nach einem Fehler, den nur der Nutzer beheben
   * kann, passiert nichts: Auf wiederholte Versuche mit einem falschen Token reagiert GitHub mit einer Sperre.
   * @returns {Promise<void>}
   */
  anstossen() {
    if (this.fehler && !this.fehler.vorlaeufig) return Promise.resolve();
    if (this.fehler && this.fehler.fruehestens > this.umfeld.jetzt().getTime()) return Promise.resolve();
    return this.abgleichen();
  }

  /** Auf dem Gerät hat sich etwas geändert; der Stand geht gleich hoch. */
  aenderungMelden() {
    // Während eines Abgleichs prüft dessen Ende, ob noch etwas offen ist. Nach einem Fehler steht der nächste Versuch schon fest.
    if (!this.einrichtung || this.lauf || this.fehler) return;
    this.weckerStellen(NACH_AENDERUNG_MS);
  }

  /**
   * @private
   * @param {number} ms
   */
  weckerStellen(ms) {
    this.weckerAus?.();
    this.weckerAus = this.umfeld.spaeter(() => {
      this.weckerAus = null;
      void this.anstossen();
    }, ms);
  }

  /**
   * @private
   * @param {Einrichtung} einrichtung
   */
  async durchfuehren(einrichtung) {
    this.weckerAus?.();
    this.weckerAus = null;
    /** @type {number | null} */
    let naechsterIn = null;
    try {
      const { hinweise, offen } = await this.beiKonfliktNochmal(() => this.einmal(einrichtung));
      this.fehler = null;
      this.hinweise = hinweise;
      this.fehlversuche = 0;
      if (offen) naechsterIn = NACH_AENDERUNG_MS;
    } catch (fehler) {
      if (!(fehler instanceof AbgleichsFehler)) console.error('Abgleich fehlgeschlagen:', fehler);
      this.fehler = fehler instanceof AbgleichsFehler ? fehler : new AbgleichsFehler('Beim Abgleich ist ein unerwarteter Fehler aufgetreten.');
      if (this.fehler.vorlaeufig) {
        const abstand = Math.min(ERSTER_NEUVERSUCH_MS * 2 ** this.fehlversuche++, HOECHSTENS_NEUVERSUCH_MS);
        naechsterIn = Math.max(abstand, this.fehler.fruehestens - this.umfeld.jetzt().getTime());
      }
    }
    this.lauf = null;
    if (naechsterIn !== null) this.weckerStellen(naechsterIn);
    this.melden();
  }

  /**
   * Ein Durchgang: neue Dateien der anderen übernehmen, dann den eigenen Stand hochladen, wenn er sich geändert hat.
   * @private
   * @param {Einrichtung} einrichtung
   * @returns {Promise<{ hinweise: string[], offen: boolean }>} `offen`: Währenddessen kam eine Änderung dazu.
   */
  async einmal(einrichtung) {
    const { kasse, zufall } = this.umfeld;
    const lager = new Datenlager(einrichtung, this.umfeld.abrufen);
    const dateien = await lager.auflisten();
    const schluessel = await this.schluesselHolen(einrichtung, lager, dateien);
    const eigene = `geraet-${kasse.geraetId}.json`;
    /** @type {string[]} */
    const hinweise = [];
    let neues = false;

    // Auch die eigene Datei, wenn sie jemand anderes geschrieben hat: Ein aus einem Backup geklontes Handy hat dieselbe Kennung.
    for (const [name, sha] of dateien) {
      if (!GERAETEDATEI.test(name) || einrichtung.gesehen[name] === sha) continue;
      const datei = await lager.lesen(name);
      if (datei === null) continue;
      try {
        const zaehlung = await kasse.standUebernehmen(await entschluesseln(datei, 'stand', schluessel));
        neues ||= zaehlung.neu + zaehlung.aktualisiert > 0;
        einrichtung.gesehen[name] = sha;
      } catch (fehler) {
        if (!(fehler instanceof VerschluesselungsFehler || fehler instanceof KassenFehler)) throw fehler;
        // Die eigene Datei wird gleich ersetzt, ein Fehler darin stört nicht.
        if (name !== eigene) hinweise.push(`Von einem anderen Gerät ließ sich nichts übernehmen: ${fehler.message}`);
      }
    }
    if (neues) this.umfeld.beiNeuem();

    const { text, inhalt } = kasse.standErstellen();
    const pruefsumme = await pruefsummeVon(inhalt);
    if (einrichtung.hochgeladen !== pruefsumme || !dateien.has(eigene) || einrichtung.gesehen[eigene] !== dateien.get(eigene)) {
      const sha = await lager.schreiben(eigene, await verschluesseln(text, 'stand', schluessel, zufall), dateien.get(eigene));
      einrichtung.gesehen[eigene] = sha;
      einrichtung.hochgeladen = pruefsumme;
    }
    einrichtung.zuletzt = this.umfeld.jetzt().toISOString();
    // Nur wenn währenddessen nicht neu eingerichtet wurde.
    if (this.einrichtung === einrichtung) await this.umfeld.db.schreibe('einstellungen', einrichtung);
    return { hinweise, offen: kasse.standErstellen().inhalt !== inhalt };
  }

  /**
   * Schlüssel dieses Geräts, wenn er noch zur Metadatei passt.
   * @private
   * @param {Einrichtung} einrichtung
   * @param {Datenlager} lager
   * @param {Map<string, string>} dateien
   */
  async schluesselHolen(einrichtung, lager, dateien) {
    const sha = dateien.get(METADATEI);
    if (sha === undefined) throw new AbgleichsFehler('Im Daten-Repository fehlt die Metadatei. Bitte den Abgleich neu einrichten.');
    if (einrichtung.gesehen[METADATEI] !== sha) {
      const text = await lager.lesen(METADATEI);
      if (text === null) throw new KonfliktFehler();
      if (metadatei(text).salt !== einrichtung.salt) {
        throw new AbgleichsFehler('Der Abgleich wurde mit einer anderen Passphrase neu eingerichtet. Bitte die neue Passphrase eingeben.');
      }
      einrichtung.gesehen[METADATEI] = sha;
    }
    const schluessel = await (await this.umfeld.ablageOeffnen()).laden(einrichtung.salt);
    if (!schluessel) throw new AbgleichsFehler('Der Schlüssel ist auf diesem Gerät nicht mehr da. Bitte die Passphrase neu eingeben.');
    return schluessel;
  }

  /**
   * @private
   * @param {Datenlager} lager
   * @param {string} passphrase
   */
  async schluesselFinden(lager, passphrase) {
    const dateien = await lager.auflisten();
    const text = dateien.has(METADATEI) ? await lager.lesen(METADATEI) : null;
    if (text !== null) {
      const vorhanden = metadatei(text);
      return { salt: vorhanden.salt, schluessel: await schluesselAbleiten(passphrase, vorhanden) };
    }
    if ([...dateien.keys()].some((name) => GERAETEDATEI.test(name))) {
      throw new AbgleichsFehler(
        'Im Daten-Repository liegen Daten, aber die Metadatei fehlt. Bitte dort alle Dateien löschen und dann jedes Gerät neu einrichten. ' +
          'Die Reisen auf den Geräten bleiben erhalten.',
      );
    }
    const neu = await metadateiAnlegen(passphrase, this.umfeld.zufall);
    await lager.schreiben(METADATEI, JSON.stringify(neu.metadatei), undefined);
    return { salt: neu.metadatei.salt, schluessel: neu.schluessel };
  }

  /**
   * Wiederholt einen Vorgang von vorn, wenn ein anderes Gerät gleichzeitig hochgeladen hat.
   * @private
   * @template T
   * @param {() => Promise<T>} vorgang
   * @returns {Promise<T>}
   */
  async beiKonfliktNochmal(vorgang) {
    for (let versuch = 1; ; versuch++) {
      try {
        return await vorgang();
      } catch (fehler) {
        if (!(fehler instanceof KonfliktFehler)) throw fehler;
        if (versuch === VERSUCHE_BEI_KONFLIKT) {
          throw new AbgleichsFehler('Andere Geräte gleichen gerade gleichzeitig ab. Die App versucht es später noch einmal.', { vorlaeufig: true });
        }
        await this.umfeld.pause(versuch * 1000);
      }
    }
  }

  /** @private */
  melden() {
    for (const melden of this.beobachter) melden();
  }
}

/**
 * @param {string} text
 */
function metadatei(text) {
  try {
    return metadateiLesen(text);
  } catch (fehler) {
    if (fehler instanceof VerschluesselungsFehler) throw new AbgleichsFehler(`Der Abgleich ist nicht möglich: ${fehler.message}`);
    throw fehler;
  }
}

/**
 * Prüft die Eingaben, bevor etwas ins Netz geht.
 * @param {{ eigentuemer: string, repo: string, token: string }} eingabe
 * @returns {import('./github.js').Zugang}
 */
function zugangPruefen(eingabe) {
  const eigentuemer = eingabe.eigentuemer.trim();
  const repo = eingabe.repo.trim();
  const token = eingabe.token.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(eigentuemer)) throw new AbgleichsFehler('Bitte den Benutzernamen bei GitHub eintragen, dem das Daten-Repository gehört.');
  if (!/^[A-Za-z0-9._-]+$/.test(repo) || /^\.+$/.test(repo)) throw new AbgleichsFehler('Bitte den Namen des Daten-Repositorys eintragen, zum Beispiel „reisekasse-daten“.');
  if (!/^[A-Za-z0-9_-]+$/.test(token)) throw new AbgleichsFehler('Bitte das Token vollständig und ohne Leerzeichen eintragen.');
  return { eigentuemer, repo, token };
}

/** @param {string} text */
async function pruefsummeVon(text) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** @param {unknown} o @returns {o is Einrichtung} */
function istEinrichtung(o) {
  if (typeof o !== 'object' || o === null) return false;
  const e = /** @type {Record<string, unknown>} */ (o);
  return (
    e.schluessel === 'abgleich' &&
    [e.eigentuemer, e.repo, e.token, e.salt, e.hochgeladen].every((wert) => typeof wert === 'string') &&
    typeof e.gesehen === 'object' &&
    e.gesehen !== null &&
    (e.zuletzt === null || typeof e.zuletzt === 'string')
  );
}
