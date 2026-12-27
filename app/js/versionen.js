// @ts-check
/**
 * Versionshistorie für „Was ist neu?“ (10f): was sich für den Nutzer ändert, die neueste Version zuerst.
 * Zu jeder neuen Version gehört ein Eintrag; ein Test vergleicht den ersten mit `version.js`.
 */

/** @typedef {{ version: string, vom: string, neu: readonly string[] }} Versionseintrag */

/** @type {readonly Versionseintrag[]} */
export const VERSIONEN = Object.freeze([
  {
    version: '1.4.0',
    vom: '2026-12-27',
    neu: [
      'Ausgaben mit 0 € sind erlaubt, wenn der Betrag noch nicht bekannt ist',
      'Ein Hinweis zeigt, bei welchen Ausgaben der Betrag noch fehlt',
      'Der Import aus der alten App übernimmt auch Ausgaben mit 0 €',
      'Einstellungen der Reise: kurze Liste, „Reise abschließen“ und „Wieder öffnen“ stehen oben an derselben Stelle',
      'Wichtig: Erst alle Handys aktualisieren, dann 0 € eintragen',
    ],
  },
  {
    version: '1.3.0',
    vom: '2026-12-26',
    neu: [
      'Neue Kategorien „Verträge“ und „Kinder“',
      '„Essen gehen“ heißt jetzt „Restaurant“',
      'Kategorien werden besser erkannt',
      'Symbole aller Kategorien sind farbig',
      '„Was ist neu?“ zeigt die Änderungen jeder Version und ob es eine neuere gibt',
      'Behoben: Personen einer neuen Reise gehen beim Abgleich nicht mehr verloren',
    ],
  },
  { version: '1.2.0', vom: '2026-12-25', neu: ['Reisen löschen über den Papierkorb'] },
  { version: '1.1.0', vom: '2026-12-25', neu: ['Alle Seiten haben denselben Kopf und unten eine Leiste'] },
  {
    version: '1.0.0',
    vom: '2026-12-25',
    neu: ['Version steht in den Einstellungen', 'Hinweis, wenn eine neue Version geladen ist'],
  },
]);
