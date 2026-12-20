// @ts-check
/**
 * Einstieg der App: meldet den Service Worker an und zeigt die Oberfläche.
 */

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((fehler) => {
    console.warn('Offline-Betrieb nicht verfügbar:', fehler);
  });
}

const wurzel = document.getElementById('app');
if (wurzel) {
  const titel = document.createElement('h1');
  titel.textContent = 'Reisekasse';
  wurzel.replaceChildren(titel);
}
