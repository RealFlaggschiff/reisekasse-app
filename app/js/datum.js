// @ts-check
/**
 * Kalendertage als Text `JJJJ-MM-TT`. Ein Tag hat keine Uhrzeit und keine Zeitzone;
 * „heute“ ist der Tag in der Ortszeit des Geräts.
 */

/** @param {number} zahl */
const zweistellig = (zahl) => String(zahl).padStart(2, '0');

/**
 * Heutiger Kalendertag in der Ortszeit.
 * @param {Date} jetzt
 */
export function heute(jetzt) {
  return `${jetzt.getFullYear()}-${zweistellig(jetzt.getMonth() + 1)}-${zweistellig(jetzt.getDate())}`;
}

/**
 * @param {string} tag
 * @returns {{ jahr: number, monat: number, tagImMonat: number } | null}
 */
function zerlegen(tag) {
  const treffer = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tag);
  if (!treffer) return null;
  const [jahr, monat, tagImMonat] = [Number(treffer[1]), Number(treffer[2]), Number(treffer[3])];
  const d = new Date(Date.UTC(jahr, monat - 1, tagImMonat));
  if (d.getUTCFullYear() !== jahr || d.getUTCMonth() !== monat - 1 || d.getUTCDate() !== tagImMonat) return null;
  return { jahr, monat, tagImMonat };
}

/**
 * Prüft, ob der Text ein echter Kalendertag ist (also nicht der 30. Februar).
 * @param {string} tag
 */
export function istKalendertag(tag) {
  return zerlegen(tag) !== null;
}

/**
 * Tag zum Anzeigen: „Heute“, „Gestern“ oder z. B. „Fr., 18. Dez.“; mit Jahr, wenn es nicht das aktuelle ist.
 * @param {string} tag
 * @param {string} heuteTag
 */
export function tagAnzeigen(tag, heuteTag) {
  const t = zerlegen(tag);
  const h = zerlegen(heuteTag);
  if (!t || !h) return tag;
  const zeit = Date.UTC(t.jahr, t.monat - 1, t.tagImMonat);
  const abstand = Math.round((Date.UTC(h.jahr, h.monat - 1, h.tagImMonat) - zeit) / 86_400_000);
  if (abstand === 0) return 'Heute';
  if (abstand === 1) return 'Gestern';
  return new Intl.DateTimeFormat('de-DE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: t.jahr === h.jahr ? undefined : 'numeric',
    timeZone: 'UTC',
  }).format(zeit);
}

/**
 * Tag als „20.12.2026“, z. B. für geteilte Texte.
 * @param {string} tag
 */
export function tagKurz(tag) {
  const t = zerlegen(tag);
  return t ? `${zweistellig(t.tagImMonat)}.${zweistellig(t.monat)}.${t.jahr}` : tag;
}

/**
 * Zeitraum zum Anzeigen ohne doppelte Angaben: „18.–22.12.2026“, „28.11.–03.12.2026“ oder „28.12.2026–03.01.2027“.
 * @param {string} von
 * @param {string} bis
 */
export function zeitraumAnzeigen(von, bis) {
  const a = zerlegen(von);
  const b = zerlegen(bis);
  if (!a || !b || von === bis) return tagKurz(von);
  if (a.jahr !== b.jahr) return `${tagKurz(von)}–${tagKurz(bis)}`;
  const monat = a.monat === b.monat ? '' : `${zweistellig(a.monat)}.`;
  return `${zweistellig(a.tagImMonat)}.${monat}–${tagKurz(bis)}`;
}

/**
 * Uhrzeit `SS:MM` in der Ortszeit, z. B. als Vorbelegung beim Erfassen.
 * @param {Date} jetzt
 */
export function uhrzeit(jetzt) {
  return `${zweistellig(jetzt.getHours())}:${zweistellig(jetzt.getMinutes())}`;
}

/**
 * Zeitpunkt in der Ortszeit, mitten im Satz: „heute, 14:32“, „gestern, 21:05“ oder „Mo., 14. Dez., 09:12“.
 * @param {string} iso
 * @param {Date} jetzt
 */
export function zeitpunktAnzeigen(iso, jetzt) {
  const zeit = new Date(iso);
  const tag = tagAnzeigen(heute(zeit), heute(jetzt));
  return `${tag === 'Heute' || tag === 'Gestern' ? tag.toLowerCase() : tag}, ${uhrzeit(zeit)}`;
}

/**
 * Prüft eine Uhrzeit `SS:MM` von 00:00 bis 23:59.
 * @param {string} text
 */
export function istUhrzeit(text) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(text);
}
