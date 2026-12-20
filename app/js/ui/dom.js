// @ts-check
/**
 * Kleine Hilfe zum Bauen von Elementen. Texte werden immer als Text eingesetzt, nie als HTML.
 */

/** @typedef {Node | string | number | null | undefined | false} Kind */

/**
 * Erzeugt ein Element. Eigenschaften, die mit `on` beginnen, werden zu Ereignissen (`onclick` → `click`);
 * `class` setzt die Klassen; bekannte DOM-Eigenschaften (`value`, `disabled`, `type` …) werden direkt gesetzt,
 * alles andere als Attribut. `false`, `null` und `undefined` werden ausgelassen.
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {Record<string, unknown>} [eigenschaften]
 * @param {...(Kind | Kind[])} kinder
 * @returns {HTMLElementTagNameMap[K]}
 */
export function h(tag, eigenschaften = {}, ...kinder) {
  const element = document.createElement(tag);
  for (const [name, wert] of Object.entries(eigenschaften)) {
    if (wert === undefined || wert === null || wert === false) continue;
    if (name.startsWith('on') && typeof wert === 'function') {
      element.addEventListener(name.slice(2), /** @type {EventListener} */ (wert));
    } else if (name === 'class') {
      element.className = String(wert);
    } else if (name in element && !name.includes('-')) {
      /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (element))[name] = wert;
    } else {
      element.setAttribute(name, wert === true ? '' : String(wert));
    }
  }
  for (const kind of kinder.flat()) {
    if (kind === null || kind === undefined || kind === false) continue;
    element.append(kind instanceof Node ? kind : String(kind));
  }
  return element;
}
