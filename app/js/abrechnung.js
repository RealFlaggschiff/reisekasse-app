// @ts-check
/**
 * Abrechnung als einfacher Text zum Teilen, z. B. per WhatsApp oder Mail an Mitreisende ohne App.
 * Der Text verlässt das Gerät nur, wenn der Nutzer ihn selbst teilt.
 */
import { tagKurz } from './datum.js';
import { betragAnzeigen } from './geld.js';

/**
 * Kurz: Summe, Salden und Überweisungen. Ausführlich: zusätzlich jede Ausgabe und Zahlung.
 * @typedef {'kurz' | 'ausfuehrlich'} Umfang
 */

/**
 * @param {import('./kasse.js').Kasse} kasse
 * @param {string} reiseId
 * @param {Umfang} umfang
 * @returns {string}
 */
export function abrechnungsText(kasse, reiseId, umfang) {
  const reise = kasse.reise(reiseId);
  const code = reise.basiswaehrung;
  const geld = (/** @type {number} */ betrag) => betragAnzeigen(betrag, code);
  const name = (/** @type {string} */ id) => kasse.personen.get(id)?.name ?? '?';
  const { summe, salden, ueberweisungen } = kasse.abrechnung(reiseId);
  const buchungen = [...kasse.buchungenDerReise(reiseId)].reverse();
  const ausgaben = buchungen.filter((b) => b.art === 'ausgabe');
  const zahlungen = buchungen.filter((b) => b.art === 'zahlung');

  const zeilen = [
    `Reisekasse: ${reise.name}`,
    `Gesamt: ${geld(summe)} (${ausgaben.length} ${ausgaben.length === 1 ? 'Ausgabe' : 'Ausgaben'})`,
    '',
    'Saldo',
    ...[...salden].map(([id, saldo]) => `${name(id)}: ${saldo > 0 ? '+' : ''}${geld(saldo)}`),
    '',
  ];
  if (ueberweisungen.length === 0) {
    zeilen.push('Alle sind quitt.');
  } else {
    zeilen.push('So wird ausgeglichen', ...ueberweisungen.map((u) => `${name(u.von)} → ${name(u.an)}: ${geld(u.betrag)}`));
  }
  if (umfang === 'kurz') return zeilen.join('\n');
  if (ausgaben.length > 0) {
    zeilen.push(
      '',
      'Ausgaben',
      ...ausgaben.map((b) => {
        const fuer = b.fuerPersonen.length === reise.personenIds.length ? 'alle' : b.fuerPersonen.map(name).join(', ');
        const zusatz = [...original(b), `${name(b.bezahltVon)} für ${fuer}`].join(', ');
        return `${tagKurz(b.datum)} ${b.beschreibung || 'Ohne Beschreibung'}: ${geld(b.betragBasis)} (${zusatz})`;
      }),
    );
  }
  if (zahlungen.length > 0) {
    zeilen.push(
      '',
      'Zahlungen',
      ...zahlungen.map((b) => {
        const zusatz = [...original(b), ...(b.beschreibung ? [b.beschreibung] : [])].join(', ');
        return `${tagKurz(b.datum)} ${name(b.bezahltVon)} → ${b.fuerPersonen.map(name).join(', ')}: ${geld(b.betragBasis)}${zusatz ? ` (${zusatz})` : ''}`;
      }),
    );
  }
  return zeilen.join('\n');

  /**
   * Originalbetrag, wenn die Buchung in einer anderen Währung war.
   * @param {import('./eintraege.js').Buchung} b
   * @returns {string[]}
   */
  function original(b) {
    return b.waehrung === code ? [] : [betragAnzeigen(b.betrag, b.waehrung)];
  }
}
