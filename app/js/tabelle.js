// @ts-check
/**
 * Ausgaben einer Reise als Tabelle für Excel (10a). Die Datei ist unverschlüsselt und verlässt das Gerät nur, wenn der Nutzer
 * sie selbst speichert oder teilt.
 */
import { anteileAllerBuchungen, zahlerVon } from './berechnung.js';
import { tagKurz } from './datum.js';
import { betragAlsEingabe } from './geld.js';
import { KONTO_NAME } from './kasse.js';
import { kategorie } from './kategorien.js';

/** Ohne dieses Zeichen am Anfang zeigt Excel Umlaute falsch an. */
const UTF8_KENNUNG = '\ufeff';

/**
 * CSV, wie ein deutsches Excel es beim Öffnen erwartet: Semikolon, Komma in Zahlen, Datum als TT.MM.JJJJ. Zahlungen fehlen,
 * damit die Summe einer Spalte die Ausgaben der Reise ergibt.
 * @param {import('./kasse.js').Kasse} kasse
 * @param {string} reiseId
 * @returns {{ dateiname: string, text: string }}
 */
export function tabelleErstellen(kasse, reiseId) {
  const reise = kasse.reise(reiseId);
  const code = reise.basiswaehrung;
  const name = (/** @type {string} */ id) => kasse.personen.get(id)?.name ?? '?';
  const buchungen = kasse.buchungenDerReise(reiseId);
  // Mit den Zahlungen: Auch sie haben Restcents, sonst passten die Anteile nicht zum Saldo.
  const anteile = anteileAllerBuchungen(reise, buchungen);

  const kopf = [
    ...['Datum', 'Uhrzeit', 'Beschreibung', 'Kategorie', 'Betrag', 'Währung', `Kurs (1 ${code} = …)`, `Betrag in ${code}`, 'Bezahlt von'],
    ...reise.personenIds.map((id) => `Anteil ${name(id)}`),
  ];
  const zeilen = buchungen
    .filter((b) => b.art === 'ausgabe')
    .reverse()
    .map((b) => {
      const zahler = zahlerVon(b);
      return [
        tagKurz(b.datum),
        b.zeit ?? '',
        textfeld(b.beschreibung),
        kategorie(b.kategorie).name,
        betragAlsEingabe(b.betrag, b.waehrung),
        b.waehrung,
        b.waehrung === code ? '' : b.kurs.replace('.', ','),
        betragAlsEingabe(b.betragBasis, code),
        textfeld(zahler.length > 1 ? `${KONTO_NAME} (${zahler.map(name).join(', ')})` : name(b.bezahltVon)),
        ...reise.personenIds.map((id) => {
          const anteil = anteile.get(b.id)?.get(id);
          return anteil === undefined ? '' : betragAlsEingabe(anteil, code);
        }),
      ];
    });
  const text = [kopf.map(textfeld), ...zeilen].map((felder) => `${felder.join(';')}\r\n`).join('');
  return { dateiname: `reisekasse-${dateinamenteil(reise.name)}.csv`, text: UTF8_KENNUNG + text };
}

/**
 * Text für ein Feld. Beginnt er wie eine Formel, kommt ein Apostroph davor: Excel würde ihn sonst ausrechnen, und eine
 * Beschreibung kann auch von einem anderen Gerät oder aus einer Datei stammen.
 * @param {string} text
 */
function textfeld(text) {
  const harmlos = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[;"\r\n]/.test(harmlos) ? `"${harmlos.replaceAll('"', '""')}"` : harmlos;
}

/**
 * Name der Reise ohne Zeichen, die in Dateinamen Ärger machen, z. B. „Süd-Nord“ aus „Süd/Nord“.
 * @param {string} name
 */
function dateinamenteil(name) {
  // U+FE0F hängt unsichtbar an manchen Emoji und bliebe sonst allein übrig.
  const teil = name.normalize('NFC').replaceAll('\ufe0f', '').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  return teil || 'reise';
}
