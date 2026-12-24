// @ts-check
/**
 * Abgleich mehrerer Geräte über ein privates Daten-Repository (8b).
 *
 * Im Repository liegen die Metadatei und je Gerät eine verschlüsselte Datei mit allem, was dieses Gerät kennt. Jedes
 * Gerät schreibt nur seine eigene. Ein Abgleich liest, was sich bei den anderen geändert hat, führt es nach `id`
 * zusammen und lädt danach den eigenen Stand hoch. So hat jedes Gerät am Ende alles, egal wer wann online war.
 */
import { heute, istKalendertag, tagKurz } from './datum.js';
import { AbgleichsFehler, Datenlager, KonfliktFehler } from './github.js';
import { KassenFehler } from './kasse.js';
import {
  entschluesseln,
  metadateiAnlegen,
  metadateiLesen,
  schluesselAbleiten,
  sicherungEntschluesseln,
  sicherungsdateiErstellen,
  sicherungsdateiLesen,
  verschluesseln,
  VerschluesselungsFehler,
} from './verschluesselung.js';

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
 * @property {string} tokenBis Letzter gültiger Tag des Tokens laut Nutzer, leer ohne Ablauf. GitHub verrät ihn der App nicht.
 * @property {string} salt aus der Metadatei; dazu gehört der Schlüssel in der Schlüsselablage
 * @property {import('./verschluesselung.js').Metadatei} [metadatei] Für Sicherungen ohne Netz (10a). Fehlt, solange die
 *   Passphrase nicht mehr gilt, und nach einem Update von einer älteren Fassung der App bis zum nächsten Abgleich.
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
 * @property {boolean} vorlaeufig Der Fehler geht wahrscheinlich von selbst vorbei, z. B. ohne Netz.
 * @property {'zugang' | 'passphrase' | null} beheben Was neu einzugeben ist, damit es wieder geht.
 * @property {string[]} hinweise Was sich von einzelnen Geräten nicht übernehmen ließ.
 * @property {string} tokenBis
 */

/**
 * Etwas, um das sich der Nutzer kümmern muss.
 * @typedef {{ text: string, beheben: 'zugang' | 'passphrase' | null }} Problem
 */

/** @typedef {{ eigentuemer: string, repo: string, token: string, tokenBis: string }} Zugangseingabe Ein leeres Token heißt: unverändert. */

const METADATEI = 'reisekasse.json';
const GERAETEDATEI = /^geraet-[A-Za-z0-9-]+\.json$/;
/** So lange nach der letzten Änderung geht der Stand hoch; mehrere Änderungen kurz hintereinander gehen zusammen. */
const NACH_AENDERUNG_MS = 5_000;
const ERSTER_NEUVERSUCH_MS = 60_000;
const HOECHSTENS_NEUVERSUCH_MS = 30 * 60_000;
/** Länger kann ein Wecker im Browser nicht warten, er klingelte sonst sofort. Danach wird neu geprüft. */
const HOECHSTENS_WARTEN_MS = 24 * 3_600_000;
const VERSUCHE_BEI_KONFLIKT = 4;
/** So viele Tage vorher erinnert die App daran, dass das Token abläuft. */
const TOKEN_ERINNERUNG_TAGE = 14;

/**
 * Muss der Nutzer etwas tun? Was von selbst vorbeigeht, zählt nicht.
 * @param {Zustand} zustand
 * @param {string} heuteTag
 * @returns {Problem | null}
 */
export function abgleichProblem(zustand, heuteTag) {
  if (!zustand.eingerichtet) return null;
  if (zustand.fehler && !zustand.vorlaeufig) return { text: zustand.fehler, beheben: zustand.beheben };
  if (zustand.hinweise.length > 0) return { text: zustand.hinweise.join(' '), beheben: null };
  if (zustand.tokenBis === '') return null;
  const tage = Math.round((Date.parse(zustand.tokenBis) - Date.parse(heuteTag)) / 86_400_000);
  if (tage > TOKEN_ERINNERUNG_TAGE) return null;
  const tag = tagKurz(zustand.tokenBis);
  return { text: tage < 0 ? `Das Token ist seit dem ${tag} abgelaufen.` : `Das Token läuft am ${tag} ab.`, beheben: 'zugang' };
}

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
      vorlaeufig: this.fehler?.vorlaeufig ?? false,
      beheben: this.fehler?.beheben ?? null,
      hinweise: [...this.hinweise],
      tokenBis: this.einrichtung?.tokenBis ?? '',
    };
  }

  /**
   * Eingerichteter Zugang zum Anzeigen, ohne das Token.
   * @returns {{ eigentuemer: string, repo: string, tokenBis: string } | null}
   */
  zugang() {
    if (!this.einrichtung) return null;
    const { eigentuemer, repo, tokenBis } = this.einrichtung;
    return { eigentuemer, repo, tokenBis };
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
   * Erster Schritt der Einrichtung: Prüft den Zugang bei GitHub, ohne etwas zu ändern.
   * @param {Zugangseingabe} eingabe
   * @returns {Promise<'neu' | 'eingeben' | 'bekannt'>} Ob die Passphrase auszudenken ist (erstes Gerät), einzugeben ist
   *   oder das Gerät den Schlüssel schon hat.
   */
  async zugangPruefen(eingabe) {
    const lager = new Datenlager(this.zugangLesen(eingabe), this.umfeld.abrufen);
    await lager.pruefen();
    const vorhanden = await this.beiKonfliktNochmal(() => this.metadateiHolen(lager));
    if (!vorhanden) return 'neu';
    return (await (await this.umfeld.ablageOeffnen()).laden(vorhanden.salt)) ? 'bekannt' : 'eingeben';
  }

  /**
   * Richtet den Abgleich auf diesem Gerät ein. Das erste Gerät legt die Metadatei an, jedes weitere muss dieselbe
   * Passphrase nennen. Lädt noch keine Reisedaten hoch. Die Passphrase wird nirgends aufbewahrt.
   * @param {Zugangseingabe & { passphrase: string | null }} eingabe Ohne Passphrase, wenn das Gerät den Schlüssel schon hat.
   */
  async einrichten(eingabe) {
    await this.zugangUebernehmen(this.zugangLesen(eingabe), eingabe.passphrase);
  }

  /**
   * @private
   * @param {Zugangseingabe} zugang schon geprüft
   * @param {string | null} passphrase
   */
  async zugangUebernehmen(zugang, passphrase) {
    const lager = new Datenlager(zugang, this.umfeld.abrufen);
    await lager.pruefen();
    const { metadatei: gefunden, schluessel } = await this.beiKonfliktNochmal(() => this.schluesselFinden(lager, passphrase));
    const { salt } = gefunden;
    await (await this.umfeld.ablageOeffnen()).ablegen(salt, schluessel);
    // Ein Abgleich mit dem alten Zugang endet erst, sonst meldet er danach noch dessen Fehler.
    while (this.lauf) await this.lauf;
    const bisher = this.einrichtung;
    const dasselbe = bisher && bisher.eigentuemer === zugang.eigentuemer && bisher.repo === zugang.repo && bisher.salt === salt;
    /** @type {Einrichtung} */
    const einrichtung = {
      schluessel: 'abgleich',
      ...zugang,
      salt,
      metadatei: gefunden,
      gesehen: dasselbe ? { ...bisher.gesehen } : {},
      hochgeladen: dasselbe ? bisher.hochgeladen : '',
      zuletzt: dasselbe ? bisher.zuletzt : null,
    };
    this.einrichtung = einrichtung;
    this.fehler = null;
    this.hinweise = [];
    this.fehlversuche = 0;
    await this.umfeld.db.schreibe('einstellungen', einrichtung);
    this.melden();
  }

  /**
   * Gibt nur die Passphrase neu ein, der Zugang bleibt.
   * @param {string} passphrase
   */
  async passphraseEingeben(passphrase) {
    if (!this.einrichtung) throw new AbgleichsFehler('Der Abgleich ist noch nicht eingerichtet.');
    const { eigentuemer, repo, token, tokenBis } = this.einrichtung;
    // Ohne die Eingaben neu zu prüfen: Ein Datum, das inzwischen vorbei ist, ließe sich hier nicht ändern.
    await this.zugangUebernehmen({ eigentuemer, repo, token, tokenBis }, passphrase);
  }

  /**
   * Verschlüsselt dieses Gerät Sicherungen mit der Passphrase des Abgleichs, also ohne Eingabe? Gilt sie nicht mehr, weil der
   * Abgleich woanders neu eingerichtet wurde, dann nicht: Der Nutzer würde später die neue eingeben.
   */
  sicherungOhneEingabe() {
    return this.einrichtung?.metadatei !== undefined && this.fehler?.beheben !== 'passphrase';
  }

  /**
   * Verschlüsselt eine Sicherung, mit dem Schlüssel des Abgleichs oder mit einer eigenen Passphrase.
   * @param {string} text
   * @param {string | null} passphrase
   * @returns {Promise<string | null>} null, wenn es ohne Passphrase nicht geht
   */
  async sicherungVerschluesseln(text, passphrase) {
    const { zufall } = this.umfeld;
    if (passphrase !== null) return sicherungsdateiErstellen(text, await metadateiAnlegen(passphrase, zufall), zufall);
    const gemerkt = this.sicherungOhneEingabe() ? this.einrichtung?.metadatei : undefined;
    const schluessel = gemerkt && (await this.schluesselFuerSicherung(gemerkt.salt));
    return schluessel ? sicherungsdateiErstellen(text, { metadatei: gemerkt, schluessel }, zufall) : null;
  }

  /**
   * Inhalt einer Sicherung. Unverschlüsselte aus früheren Fassungen der App und fremde Dateien kommen unverändert zurück.
   * @param {string} datei
   * @param {string | null} passphrase
   * @returns {Promise<string | null>} null, wenn die Passphrase fehlt
   */
  async sicherungOeffnen(datei, passphrase) {
    const gelesen = sicherungsdateiLesen(datei);
    if (!gelesen) return datei;
    const { metadatei: eigene, inhalt } = gelesen;
    const schluessel = passphrase === null ? await this.schluesselFuerSicherung(eigene.salt) : await schluesselAbleiten(passphrase, eigene);
    return schluessel ? sicherungEntschluesseln(inhalt, schluessel) : null;
  }

  /**
   * Schlüssel aus der Ablage. Lässt sie sich nicht lesen, zählt er als nicht vorhanden: Sichern und Einlesen gehen dann mit
   * einer Passphrase weiter.
   * @private
   * @param {string} salt
   */
  async schluesselFuerSicherung(salt) {
    try {
      return await (await this.umfeld.ablageOeffnen()).laden(salt);
    } catch (fehler) {
      console.error('Schlüsselablage nicht lesbar:', fehler);
      return undefined;
    }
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
    const warten = (this.fehler?.fruehestens ?? 0) - this.umfeld.jetzt().getTime();
    if (warten > 0) {
      // Auch der Wecker kommt hier zu früh an, wenn die Uhr des Handys inzwischen gestellt wurde.
      this.weckerStellen(warten);
      return Promise.resolve();
    }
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
    }, Math.min(ms, HOECHSTENS_WARTEN_MS));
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
    try {
      for (const [name, sha] of dateien) {
        if (!GERAETEDATEI.test(name) || einrichtung.gesehen[name] === sha) continue;
        const datei = await lager.lesen(name);
        if (datei === null) continue;
        /** @type {string[]} */
        let probleme = [];
        try {
          const ergebnis = await kasse.standUebernehmen(await entschluesseln(datei, 'stand', schluessel));
          neues ||= ergebnis.neu + ergebnis.aktualisiert > 0;
          probleme = ergebnis.hinweise;
        } catch (fehler) {
          if (!(fehler instanceof VerschluesselungsFehler || fehler instanceof KassenFehler)) throw fehler;
          probleme = [`Von einem anderen Gerät ließ sich nichts übernehmen: ${fehler.message}`];
        }
        // Bei Problemen beim nächsten Mal wieder: Vielleicht hat der Nutzer sie auf diesem Gerät behoben.
        if (probleme.length === 0) einrichtung.gesehen[name] = sha;
        // Die eigene Datei wird gleich ersetzt, ein Fehler darin stört nicht.
        if (name !== eigene) hinweise.push(...probleme);
      }
    } finally {
      // Auch wenn das Netz mittendrin abbricht: Was schon übernommen ist, gilt beim nächsten Versuch nicht mehr als neu.
      if (neues) this.umfeld.beiNeuem();
    }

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
    if (sha === undefined) throw new AbgleichsFehler('Im Daten-Repository fehlt die Metadatei. Bitte den Abgleich neu einrichten.', { beheben: 'zugang' });
    if (einrichtung.gesehen[METADATEI] !== sha || !einrichtung.metadatei) {
      const text = await lager.lesen(METADATEI);
      if (text === null) throw new KonfliktFehler();
      const aktuelle = metadatei(text);
      if (aktuelle.salt !== einrichtung.salt) {
        // Dauerhaft: Auch nach einem Neustart ohne Netz sollen Sicherungen nicht still die alte Passphrase bekommen.
        delete einrichtung.metadatei;
        if (this.einrichtung === einrichtung) await this.umfeld.db.schreibe('einstellungen', einrichtung);
        throw new AbgleichsFehler('Der Abgleich wurde mit einer anderen Passphrase neu eingerichtet. Bitte die neue Passphrase eingeben.', {
          beheben: 'passphrase',
        });
      }
      einrichtung.metadatei = aktuelle;
      einrichtung.gesehen[METADATEI] = sha;
    }
    const schluessel = await (await this.umfeld.ablageOeffnen()).laden(einrichtung.salt);
    if (!schluessel) throw schluesselFehlt();
    return schluessel;
  }

  /**
   * Metadatei aus dem Repository; null, wenn dies das erste Gerät ist.
   * @private
   * @param {Datenlager} lager
   */
  async metadateiHolen(lager) {
    const dateien = await lager.auflisten();
    if (dateien.has(METADATEI)) {
      const text = await lager.lesen(METADATEI);
      if (text === null) throw new KonfliktFehler();
      return metadatei(text);
    }
    if ([...dateien.keys()].some((name) => GERAETEDATEI.test(name))) {
      throw new AbgleichsFehler(
        'Im Daten-Repository liegen Daten, aber die Metadatei fehlt. Bitte dort alle Dateien löschen und dann jedes Gerät neu einrichten. ' +
          'Die Reisen auf den Geräten bleiben erhalten.',
      );
    }
    return null;
  }

  /**
   * @private
   * @param {Datenlager} lager
   * @param {string | null} passphrase
   */
  async schluesselFinden(lager, passphrase) {
    const vorhanden = await this.metadateiHolen(lager);
    if (passphrase === null) {
      const schluessel = vorhanden && (await (await this.umfeld.ablageOeffnen()).laden(vorhanden.salt));
      if (!schluessel) throw schluesselFehlt();
      return { metadatei: vorhanden, schluessel };
    }
    if (vorhanden) return { metadatei: vorhanden, schluessel: await schluesselAbleiten(passphrase, vorhanden) };
    const neu = await metadateiAnlegen(passphrase, this.umfeld.zufall);
    await lager.schreiben(METADATEI, JSON.stringify(neu.metadatei), undefined);
    return neu;
  }

  /**
   * Prüft die Eingaben, bevor etwas ins Netz geht.
   * @private
   * @param {Zugangseingabe} eingabe
   * @returns {Zugangseingabe}
   */
  zugangLesen(eingabe) {
    const eigentuemer = eingabe.eigentuemer.trim();
    const repo = eingabe.repo.trim();
    const { tokenBis } = eingabe;
    if (!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(eigentuemer)) throw new AbgleichsFehler('Bitte den Benutzernamen bei GitHub eintragen, dem das Daten-Repository gehört.');
    if (!/^[A-Za-z0-9._-]+$/.test(repo) || /^\.+$/.test(repo)) throw new AbgleichsFehler('Bitte den Namen des Daten-Repositorys eintragen, zum Beispiel „reisekasse-daten“.');
    const bisher = this.einrichtung;
    const dasselbe = bisher?.eigentuemer === eigentuemer && bisher.repo === repo;
    const token = eingabe.token.trim() || (dasselbe ? bisher.token : '');
    if (!/^[A-Za-z0-9_-]+$/.test(token)) throw new AbgleichsFehler('Bitte das Token vollständig und ohne Leerzeichen eintragen.');
    if (tokenBis !== '' && !istKalendertag(tokenBis)) throw new AbgleichsFehler('Dieses Datum gibt es nicht. Bitte den letzten gültigen Tag des Tokens eintragen.');
    if (tokenBis !== '' && tokenBis < heute(this.umfeld.jetzt())) throw new AbgleichsFehler('Das Datum liegt in der Vergangenheit. Bitte ein gültiges Token eintragen.');
    return { eigentuemer, repo, token, tokenBis };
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

function schluesselFehlt() {
  return new AbgleichsFehler('Der Schlüssel ist auf diesem Gerät nicht mehr da. Bitte die Passphrase neu eingeben.', { beheben: 'passphrase' });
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
    [e.eigentuemer, e.repo, e.token, e.tokenBis, e.salt, e.hochgeladen].every((wert) => typeof wert === 'string') &&
    typeof e.gesehen === 'object' &&
    e.gesehen !== null &&
    (e.zuletzt === null || typeof e.zuletzt === 'string')
  );
}
