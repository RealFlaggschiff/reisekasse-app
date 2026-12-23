// @ts-check
/**
 * Feste Liste der Kategorien und die automatische Wahl aus der Beschreibung (Stufe 5).
 * Alles läuft auf dem Gerät, ohne Internet.
 */

/**
 * `id` wird gespeichert und ändert sich nie; `symbol` und `name` sind nur für die Anzeige.
 * @typedef {{ id: string, symbol: string, name: string }} Kategorie
 */

/** @type {readonly Kategorie[]} */
export const KATEGORIEN = Object.freeze([
  { id: 'unterkunft', symbol: '🏨', name: 'Unterkunft' },
  { id: 'anreise', symbol: '✈️', name: 'Anreise' },
  { id: 'transport', symbol: '🚕', name: 'Transport' },
  { id: 'auto', symbol: '⛽', name: 'Auto' },
  { id: 'essen', symbol: '🍽', name: 'Essen gehen' },
  { id: 'lebensmittel', symbol: '🛒', name: 'Lebensmittel' },
  { id: 'getraenke', symbol: '🍻', name: 'Getränke' },
  { id: 'aktivitaeten', symbol: '🎟', name: 'Aktivitäten' },
  { id: 'ausruestung', symbol: '🥾', name: 'Ausrüstung' },
  { id: 'shopping', symbol: '🛍', name: 'Shopping' },
  { id: 'haushalt', symbol: '🏠', name: 'Haushalt' },
  { id: 'geschenke', symbol: '🎁', name: 'Geschenke' },
  { id: 'gesundheit', symbol: '💊', name: 'Gesundheit' },
  { id: 'gebuehren', symbol: '💶', name: 'Gebühren' },
  { id: 'sonstiges', symbol: '📦', name: 'Sonstiges' },
]);

export const SONSTIGES = 'sonstiges';

/**
 * Kategorie zur Kennung. Fehlt sie oder ist sie unbekannt (ältere Ausgabe, spätere Fassung der App), gilt „Sonstiges“.
 * @param {string | undefined} id
 * @returns {Kategorie}
 */
export function kategorie(id) {
  return KATEGORIEN.find((k) => k.id === id) ?? /** @type {Kategorie} */ (KATEGORIEN.find((k) => k.id === SONSTIGES));
}

/** @param {string} id */
export function istKategorie(id) {
  return KATEGORIEN.some((k) => k.id === id);
}

/**
 * Wörter je Kategorie, deutsch und gängige englische. Wie sie verglichen werden, steht bei `trifft`.
 * Ein längeres Wort geht einem kürzeren im selben Wort vor, z. B. „Seilbahn“ vor „Bahn“.
 * @type {Record<string, string[]>}
 */
const WOERTER = {
  unterkunft: [
    'unterkunft', 'hotel', 'hostel', 'pension', 'motel', 'übernachtung', 'ferienwohnung', 'ferienhaus', 'fewo', 'apartment', 'appartement',
    'airbnb', 'zimmer', 'hütte', 'camping', 'campingplatz', 'zeltplatz', 'stellplatz', 'lodge', 'resort', 'bungalow',
    'herberge', 'jugendherberge', 'guesthouse', 'booking', 'accommodation', 'endreinigung',
  ],
  anreise: [
    'anreise', 'abreise', 'rückreise', 'heimreise', 'flug', 'flight', 'flughafen', 'airport', 'airline', 'lufthansa', 'eurowings',
    'ryanair', 'easyjet', 'condor', 'bahn', 'zug', 'zugticket', 'zugfahrt', 'train', 'fernbus', 'flixbus', 'fähre', 'ferry',
    'gepäck', 'baggage', 'luggage',
  ],
  transport: [
    'transport', 'taxi', 'cab', 'bolt', 'grab', 'tuktuk', 'tuk', 'rikscha', 'bus', 'busticket', 'busfahrt', 'shuttle', 'transfer',
    'metro', 'subway', 'ubahn', 'sbahn', 'straßenbahn', 'tram', 'nahverkehr', 'fahrkarte', 'fahrschein', 'scooter', 'roller',
    'bike', 'mietrad', 'leihrad', 'fahrrad',
  ],
  auto: [
    'auto', 'tanken', 'tankstelle', 'benzin', 'diesel', 'sprit', 'fuel', 'gas', 'maut', 'vignette', 'autobahn', 'parken',
    'parkhaus', 'parkplatz', 'parkgebühr', 'parkticket', 'parking', 'mietwagen', 'mietauto', 'leihwagen', 'autovermietung',
    'rental', 'sixt', 'europcar', 'hertz', 'avis', 'waschanlage', 'autowäsche', 'werkstatt', 'reifen', 'ladestation',
  ],
  essen: [
    'essen', 'abendessen', 'mittagessen', 'frühstück', 'brunch', 'restaurant', 'gasthaus', 'gasthof', 'wirtshaus', 'imbiss',
    'pizza', 'pizzeria', 'pasta', 'burger', 'döner', 'kebab', 'sushi', 'tapas', 'pommes', 'currywurst', 'eis', 'eisdiele',
    'gelato', 'kuchen', 'cafe', 'dinner', 'lunch', 'breakfast', 'snack', 'streetfood', 'takeaway', 'lieferando', 'mcdonalds',
    'kantine', 'mensa', 'brotzeit', 'jause', 'einkehr',
  ],
  lebensmittel: [
    'lebensmittel', 'supermarkt', 'supermarket', 'wochenmarkt', 'minimarkt', 'einkauf', 'einkaufen', 'grocery', 'groceries',
    'edeka', 'rewe', 'aldi', 'lidl', 'penny', 'kaufland', 'migros', 'coop', 'carrefour', 'tesco', '7eleven', 'bäcker',
    'bäckerei', 'brot', 'brötchen', 'obst', 'gemüse', 'metzger', 'fleisch', 'käse', 'milch', 'proviant', 'vorräte',
  ],
  getraenke: [
    'getränke', 'drink', 'drinks', 'bier', 'beer', 'wein', 'wine', 'cocktail', 'longdrink', 'bar', 'kneipe', 'pub', 'biergarten',
    'kaffee', 'coffee', 'espresso', 'cappuccino', 'starbucks', 'tee', 'wasser', 'cola', 'saft', 'schnaps', 'aperol', 'sekt',
    'prosecco',
  ],
  aktivitaeten: [
    'aktivität', 'eintritt', 'eintrittskarte', 'entrance', 'museum', 'ausstellung', 'tour', 'führung', 'ausflug', 'sightseeing',
    'rundfahrt', 'bootstour', 'skipass', 'liftpass', 'lift', 'liftkarte', 'seilbahn', 'bergbahn', 'gondel', 'rodelbahn',
    'skikurs', 'skischule', 'kino', 'theater', 'konzert', 'festival', 'show', 'stadion', 'zoo', 'aquarium', 'freizeitpark',
    'wasserpark', 'schwimmbad', 'freibad', 'therme', 'sauna', 'spa', 'massage', 'tauchen', 'schnorcheln', 'surfen', 'surfkurs',
    'kajak', 'kanu', 'rafting', 'klettern', 'kletterhalle', 'minigolf', 'bowling', 'safari', 'guide', 'bergführer', 'tempel',
    'temple', 'wanderung',
  ],
  ausruestung: [
    'ausrüstung', 'equipment', 'gear', 'verleih', 'skiverleih', 'leihgebühr', 'ausleihe', 'rucksack', 'zelt', 'schlafsack',
    'isomatte', 'kartusche', 'gaskartusche', 'stirnlampe', 'taschenlampe', 'wanderschuhe', 'wanderstöcke', 'stöcke',
    'regenjacke', 'regenschirm', 'helm', 'neopren', 'schnorchelset', 'decathlon', 'outdoor', 'wanderkarte', 'kompass',
    'powerbank', 'adapter',
  ],
  shopping: [
    'shopping', 'einkaufsbummel', 'souvenir', 'andenken', 'kleidung', 'klamotten', 'schuhe', 'shirt', 'tshirt', 'hose', 'jacke',
    'kleid', 'sonnenbrille', 'bücher', 'buchhandlung', 'reiseführer', 'zeitschrift', 'zeitung', 'elektronik', 'kabel',
    'ladekabel', 'handyhülle', 'boutique', 'kosmetik', 'parfum', 'schmuck', 'tasche',
  ],
  haushalt: [
    'haushalt', 'drogerie', 'dm', 'rossmann', 'putzmittel', 'reinigungsmittel', 'spülmittel', 'waschmittel', 'klopapier',
    'toilettenpapier', 'küchenrolle', 'müllbeutel', 'batterie', 'glühbirne', 'strom', 'internet', 'miete', 'nebenkosten',
    'reinigung', 'wäscherei', 'waschsalon', 'laundry', 'ikea', 'baumarkt', 'möbel', 'deko',
  ],
  geschenke: ['geschenk', 'gift', 'mitbringsel', 'präsent', 'blumen', 'gutschein', 'geburtstag', 'hochzeit', 'spende'],
  gesundheit: [
    'gesundheit', 'apotheke', 'pharmacy', 'arzt', 'zahnarzt', 'doctor', 'krankenhaus', 'klinik', 'hospital', 'medikament',
    'medizin', 'tabletten', 'pflaster', 'sonnencreme', 'sunscreen', 'mückenspray', 'mückenschutz', 'insektenschutz', 'impfung',
    'physio', 'optiker',
  ],
  gebuehren: [
    'gebühr', 'fee', 'fees', 'kurtaxe', 'ortstaxe', 'touristensteuer', 'citytax', 'steuer', 'visum', 'visa', 'bank', 'abhebung',
    'geldautomat', 'atm', 'provision', 'versicherung', 'reiseversicherung', 'porto', 'briefmarken', 'toilette', 'wc',
    'roaming', 'simkarte', 'esim', 'sim', 'bußgeld', 'strafzettel', 'strafe',
  ],
};

/**
 * Macht Text vergleichbar: klein, ohne Akzente, Umlaute und ihre Umschreibung gleich („Hütte“, „Huette“, „Hutte“),
 * Bindestriche und Apostrophe weg („Tuk-Tuk“ = „tuktuk“).
 * @param {string} text
 */
function vereinfacht(text) {
  return text
    .toLocaleLowerCase('de')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ae/g, 'a')
    .replace(/oe/g, 'o')
    .replace(/ue/g, 'u')
    .replace(/[-'’]/g, '');
}

/** @param {string} text */
function woerter(text) {
  return vereinfacht(text).split(/[^a-z0-9]+/).filter((w) => w !== '');
}

/** Vereinfachte Wörter je Kategorie in der Reihenfolge der Liste. */
const SUCHLISTE = KATEGORIEN.flatMap((k) => (WOERTER[k.id] ?? []).map((wort) => ({ id: k.id, wort: vereinfacht(wort) })));

/**
 * Ob ein Wort der Beschreibung zu einem Suchwort passt.
 * - Bis drei Buchstaben nur als ganzes Wort („Eis“, aber nicht „Eisenbahn“).
 * - Sonst auch mit Endung („Hotels“) oder als Ende eines zusammengesetzten Worts („Wanderhütte“).
 * - Ab fünf Buchstaben darf der letzte Buchstabe fehlen oder falsch sein („Hote“, „Hotek“).
 * @param {string} wort
 * @param {string} such
 */
function trifft(wort, such) {
  const n = such.length;
  if (n <= 3) return wort === such;
  if (wort.startsWith(such) || wort.endsWith(such)) return true;
  return n >= 5 && Math.abs(wort.length - n) <= 1 && wort.startsWith(such.slice(0, n - 1));
}

/**
 * Kategorie nur aus den Wörtern der Beschreibung. Das erste Wort mit Treffer zählt; passen dort mehrere Suchwörter,
 * gewinnt das längste, bei gleicher Länge die Kategorie weiter oben in der Liste. Ohne Treffer „Sonstiges“.
 * @param {string} beschreibung
 * @returns {string} Kennung der Kategorie
 */
export function kategorieAusWoertern(beschreibung) {
  for (const wort of woerter(beschreibung)) {
    let bester = { id: SONSTIGES, laenge: 0 };
    for (const { id, wort: such } of SUCHLISTE) {
      if (such.length > bester.laenge && trifft(wort, such)) bester = { id, laenge: such.length };
    }
    if (bester.laenge > 0) return bester.id;
  }
  return SONSTIGES;
}

/**
 * Beschreibung in einer Form, in der gleiche Beschreibungen gleich sind, egal wie geschrieben.
 * Leer, wenn nichts Vergleichbares darin steht.
 * @param {string} beschreibung
 */
export function beschreibungVergleichbar(beschreibung) {
  return woerter(beschreibung).join(' ');
}
