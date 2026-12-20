// @ts-check
/**
 * Währungen und Geldbeträge. Beträge sind ganze Zahlen in der kleinsten Einheit der Währung (R1).
 */

/** Diese Währungen stehen in Auswahllisten oben. */
const HAEUFIG = ['EUR', 'USD', 'CHF', 'GBP'];

/**
 * Alle Währungen, die der Browser kennt, mit deutschem Namen. Häufige zuerst, dann nach Code.
 * @returns {{ code: string, name: string }[]}
 */
export function waehrungen() {
  const namen = new Intl.DisplayNames(['de'], { type: 'currency' });
  const alle = Intl.supportedValuesOf('currency');
  const rest = alle.filter((c) => !HAEUFIG.includes(c)).sort();
  return [...HAEUFIG.filter((c) => alle.includes(c)), ...rest].map((code) => ({ code, name: namen.of(code) ?? code }));
}
