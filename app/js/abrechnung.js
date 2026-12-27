// @ts-check
/**
 * Abrechnung als einfacher Text zum Teilen, z. B. per WhatsApp oder Mail an Mitreisende ohne App.
 * Der Text verlässt das Gerät nur, wenn der Nutzer ihn selbst teilt.
 */
import { teilVon, zahlerVon } from './berechnung.js';
import { tagKurz } from './datum.js';
import { betragAnzeigen } from './geld.js';
import { KONTO_NAME } from './kasse.js';
import { kategorie } from './kategorien.js';

/**
 * Hinweis auf Ausgaben, deren Betrag noch nachgetragen wird.
 * @param {number} anzahl
 */
export function betragFehltText(anzahl) {
  return `Bei ${anzahl} ${anzahl === 1 ? 'Ausgabe' : 'Ausgaben'} fehlt noch der Betrag.`;
}

/**
 * Kurz: Summe, Salden und Überweisungen. Ausführlich: zusätzlich die Summen nach Kategorien und je Person,
 * was sie bezahlt und verbraucht hat und welche Zahlungen sie geleistet oder bekommen hat, mit der Rechnung bis zum Saldo.
 * @typedef {'kurz' | 'ausfuehrlich'} Umfang
 */

/**
 * @param {import('./kasse.js').Kasse} kasse
 * @param {string} reiseId
 * @param {Umfang} umfang
 * @param {boolean} [mitKonto] Ausgleich über das gemeinsame Konto, falls es eingeschaltet ist.
 * @returns {string}
 */
export function abrechnungsText(kasse, reiseId, umfang, mitKonto = false) {
  const reise = kasse.reise(reiseId);
  const code = reise.basiswaehrung;
  const geld = (/** @type {number} */ betrag) => betragAnzeigen(betrag, code);
  const name = (/** @type {string | null} */ id) => (id === null ? KONTO_NAME : (kasse.personen.get(id)?.name ?? '?'));
  const { summe, salden, ...einzeln } = kasse.abrechnung(reiseId);
  const ueberKonto = mitKonto ? kasse.kontoAusgleich(reiseId) : null;
  const ueberweisungen = ueberKonto ? [...ueberKonto.ueberweisungen, ...ueberKonto.innen] : einzeln.ueberweisungen;
  const buchungen = [...kasse.buchungenDerReise(reiseId)].reverse();
  const ausgaben = buchungen.filter((b) => b.art === 'ausgabe');
  const zahlungen = buchungen.filter((b) => b.art === 'zahlung');
  const ohneBetrag = kasse.ausgabenOhneBetrag(reiseId);

  const zeilen = [
    `Reisekasse: ${reise.name}`,
    `Gesamt: ${geld(summe)} (${ausgaben.length} ${ausgaben.length === 1 ? 'Ausgabe' : 'Ausgaben'})`,
    ...(ohneBetrag > 0 ? [betragFehltText(ohneBetrag)] : []),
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
  const { kategorien } = kasse.auswertung(reiseId);
  if (kategorien.length > 0) {
    zeilen.push(
      '',
      'Nach Kategorien',
      ...kategorien.map((k) => {
        const { symbol, name: kategorieName } = kategorie(k.id);
        return `${symbol} ${kategorieName}: ${geld(k.summe)} (${k.prozent} %)`;
      }),
    );
  }
  for (const id of reise.personenIds) {
    const rechnung = personenRechnung(kasse, reiseId, id);
    if (rechnung.length > 0) zeilen.push('', ...rechnung);
  }
  return zeilen.join('\n');
}

/**
 * Rechnung einer Person zum Nachvollziehen: Bezahlt, Verbraucht und Zahlungen mit Einzelposten, dann der Saldo.
 * Leere Abschnitte fallen weg; ohne jeden Posten bleibt die Rechnung leer.
 * @param {import('./kasse.js').Kasse} kasse
 * @param {string} reiseId
 * @param {string} personId
 * @returns {string[]}
 */
function personenRechnung(kasse, reiseId, personId) {
  const code = kasse.reise(reiseId).basiswaehrung;
  const geld = (/** @type {number} */ betrag) => betragAnzeigen(betrag, code);
  const mitVorzeichen = (/** @type {number} */ betrag) => `${betrag > 0 ? '+' : ''}${geld(betrag)}`;
  const name = (/** @type {string} */ id) => kasse.personen.get(id)?.name ?? '?';
  const r = kasse.saldoNachvollziehen(reiseId, personId);
  /** @param {import('./eintraege.js').Buchung} b */
  const wann = (b) => `${tagKurz(b.datum)}${b.zeit ? ` ${b.zeit}` : ''}`;
  /** @param {import('./eintraege.js').Buchung} b */
  const original = (b) => (b.waehrung === code ? [] : [betragAnzeigen(b.betrag, b.waehrung)]);
  /** @param {import('./eintraege.js').Buchung} b */
  const vomKonto = (b) => (zahlerVon(b).length > 1 ? [`${teilVon(zahlerVon(b).length)} von ${geld(b.betragBasis)}`, 'gemeinsames Konto'] : []);
  /** @param {string[]} zusatz */
  const klammer = (zusatz) => (zusatz.length > 0 ? ` (${zusatz.join(', ')})` : '');

  if (r.bezahlt.length + r.verbraucht.length + r.zahlungen.length === 0) return [];
  const zeilen = [name(personId)];
  if (r.bezahlt.length > 0) {
    zeilen.push(
      `Bezahlt: ${geld(r.summeBezahlt)}`,
      ...r.bezahlt.map(({ buchung: b, betrag }) => `• ${wann(b)} ${b.beschreibung || 'Ohne Beschreibung'}: ${geld(betrag)}${klammer([...vomKonto(b), ...original(b)])}`),
    );
  }
  if (r.verbraucht.length > 0) {
    zeilen.push(
      `Verbraucht: ${geld(r.summeVerbraucht)}`,
      ...r.verbraucht.map(({ buchung: b, betrag }) => {
        const anteil = b.fuerPersonen.length === 1 ? 'allein' : `${geld(b.betragBasis)} für ${b.fuerPersonen.length}`;
        return `• ${wann(b)} ${b.beschreibung || 'Ohne Beschreibung'}: ${geld(betrag)} (${anteil})`;
      }),
    );
  }
  if (r.zahlungen.length > 0) {
    zeilen.push(
      `Zahlungen: ${mitVorzeichen(r.summeZahlungen)}`,
      ...r.zahlungen.map(({ buchung: b, betrag }) => {
        return `• ${wann(b)} ${kasse.zahlungText(b, betrag)}: ${mitVorzeichen(betrag)}${klammer([...original(b), ...(b.beschreibung ? [b.beschreibung] : [])])}`;
      }),
    );
  }
  const zahlungsTeil = r.summeZahlungen === 0 ? '' : ` ${r.summeZahlungen > 0 ? '+' : '-'} ${geld(Math.abs(r.summeZahlungen))}`;
  zeilen.push(`Rechnung: ${geld(r.summeBezahlt)} - ${geld(r.summeVerbraucht)}${zahlungsTeil} = ${mitVorzeichen(r.saldo)}`);
  return zeilen;
}
