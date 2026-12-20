// @ts-check
/**
 * Teilen über den Teilen-Dialog des Handys; wo es den nicht gibt, in die Zwischenablage.
 */
import { KassenFehler } from '../kasse.js';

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
