// @ts-check
/**
 * Teilen über den Teilen-Dialog des Handys; wo es den nicht gibt, in die Zwischenablage. Für Mails eine eigene Adresse.
 */
import { KassenFehler } from '../kasse.js';
import { h } from './dom.js';

/**
 * @param {string} titel
 * @param {string} text
 * @returns {Promise<'geteilt' | 'kopiert' | 'abgebrochen'>}
 */
export async function teilen(titel, text) {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: titel, text });
      return 'geteilt';
    } catch (fehler) {
      if (fehler instanceof DOMException && fehler.name === 'AbortError') return 'abgebrochen';
      // NotAllowedError: Teilen hier nicht erlaubt (z. B. am Rechner); dann die Zwischenablage nehmen.
      if (!(fehler instanceof DOMException && fehler.name === 'NotAllowedError')) throw fehler;
    }
  }
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return 'kopiert';
  }
  throw new KassenFehler('Teilen geht auf diesem Gerät nicht.');
}

/**
 * Adresse, die eine neue Mail mit Betreff und Text öffnet. Über den Teilen-Dialog verlieren manche Mailprogramme
 * die Zeilenumbrüche; in einer `mailto`-Adresse sind sie als CR LF festgelegt (RFC 6068).
 * Halbe Emoji lassen sich nicht kodieren und werden ersetzt.
 * @param {string} titel
 * @param {string} text
 */
export function mailAdresse(titel, text) {
  const kodiert = (/** @type {string} */ t) => encodeURIComponent(t.replace(/\p{Surrogate}/gu, '\ufffd'));
  return `mailto:?subject=${kodiert(titel)}&body=${kodiert(text.replace(/\r?\n/g, '\r\n'))}`;
}

/** Kann der Teilen-Dialog dieses Geräts eine solche Datei annehmen? @param {File} datei */
const teilbar = (datei) => typeof navigator.canShare === 'function' && navigator.canShare({ files: [datei] });

/**
 * Der Teilen-Dialog öffnet sich nur kurz nach einem Tipp. Hat die Arbeit davor zu lange gedauert, braucht es einen weiteren.
 * @param {File} datei
 */
export function brauchtNeuenTipp(datei) {
  return teilbar(datei) && navigator.userActivation?.isActive === false;
}

/**
 * Gibt die Datei weiter: am Handy über den Teilen-Dialog (z. B. „In Dateien sichern“ oder Mail), sonst als Download.
 * @param {File} datei
 * @returns {Promise<'geteilt' | 'gespeichert' | 'abgebrochen'>}
 */
export async function dateiWeitergeben(datei) {
  if (teilbar(datei)) {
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
  const verweis = h('a', { href: adresse, download: datei.name, hidden: true });
  document.body.append(verweis);
  verweis.click();
  verweis.remove();
  setTimeout(() => URL.revokeObjectURL(adresse), 60_000);
  return 'gespeichert';
}
