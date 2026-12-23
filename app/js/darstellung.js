// @ts-check
/**
 * Hell oder dunkel (4j). Läuft im Kopf der Seite, bevor etwas zu sehen ist, sonst blitzt beim Start die falsche
 * Farbe auf. Deshalb kein Modul: Module warten, bis die Seite fertig gelesen ist.
 * Die Wahl liegt im `localStorage`, weil nur der sofort lesbar ist. Geschrieben wird sie in `ui/darstellung.js`.
 */
(() => {
  const handyDunkel = matchMedia('(prefers-color-scheme: dark)');
  /** @type {unknown} */
  let wahl = null;
  try {
    wahl = localStorage.getItem('darstellung');
  } catch (fehler) {
    console.warn('Darstellung nicht lesbar, es gilt die des Handys:', fehler);
  }
  const anwenden = () => {
    const dunkel = wahl === 'dunkel' || (wahl !== 'hell' && handyDunkel.matches);
    document.documentElement.toggleAttribute('data-dunkel', dunkel);
  };
  handyDunkel.addEventListener('change', anwenden);
  document.addEventListener('darstellung', (ereignis) => {
    wahl = /** @type {CustomEvent<string>} */ (ereignis).detail;
    anwenden();
  });
  anwenden();
})();
