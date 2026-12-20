// @ts-check
/**
 * Gemeinsame Schritte der Oberflächentests.
 */

/**
 * Legt über die Oberfläche eine Reise an.
 * @param {import('./edge.js').Seite} seite
 * @param {string} name
 * @param {string[]} personen
 */
export async function reiseAnlegen(seite, name, personen) {
  await seite.fuelle('#reise-name', name);
  for (const person of personen) {
    await seite.fuelle('#person-name', person);
    await seite.tippe('#person-hinzufuegen');
  }
  await seite.tippe('#reise-anlegen');
  await seite.warteAufElement('#neue-ausgabe');
}

/**
 * Tippt auf den Auswahlknopf mit diesem Text innerhalb eines Bereichs.
 * @param {import('./edge.js').Seite} seite
 * @param {string} bereich Selektor des Bereichs, z. B. `#fuer`.
 * @param {string} text
 */
export async function chipTippen(seite, bereich, text) {
  const index = await seite.werte(`[...document.querySelectorAll('${bereich} .chip')].findIndex((e) => e.textContent === ${JSON.stringify(text)})`);
  if (index < 0) throw new Error(`Kein Knopf „${text}“ in ${bereich}`);
  await seite.tippe(`${bereich} .chip:nth-child(${index + 1})`);
}

/**
 * Namen der gedrückten Auswahlknöpfe in einem Bereich.
 * @param {import('./edge.js').Seite} seite
 * @param {string} bereich
 * @returns {Promise<string[]>}
 */
export function gewaehlt(seite, bereich) {
  return seite.werte(`[...document.querySelectorAll('${bereich} .chip[aria-pressed="true"]')].map((e) => e.textContent)`);
}
