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
  { id: 'essen', symbol: '🍽️', name: 'Restaurant' },
  { id: 'lebensmittel', symbol: '🛒', name: 'Lebensmittel' },
  { id: 'getraenke', symbol: '🍻', name: 'Getränke' },
  { id: 'aktivitaeten', symbol: '🎟️', name: 'Aktivitäten' },
  { id: 'ausruestung', symbol: '🥾', name: 'Ausrüstung' },
  { id: 'shopping', symbol: '🛍️', name: 'Shopping' },
  { id: 'haushalt', symbol: '🏠', name: 'Haushalt' },
  { id: 'vertraege', symbol: '🛡️', name: 'Verträge' },
  { id: 'kinder', symbol: '🧸', name: 'Kinder' },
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
 * Mit `=` davor zählt ein Wort nur allein: „=reis“ trifft „Reis“, aber nicht „Reisekosten“.
 * Mit `~` davor ist es allgemein und zählt nur, wenn sonst nichts passt: „Trinkgeld Taxi“ ist Transport, „Pizzaparty“ Restaurant.
 * Beides zusammen: `~=kind` trifft nur „Kind“ und ist allgemein.
 * @type {Record<string, string[]>}
 */
const WOERTER = {
  unterkunft: [
    'unterkunft', 'hotel', 'hostel', 'pension', 'motel', 'übernachtung', 'ferienwohnung', 'ferienhaus', 'fewo', 'apartment',
    'appartement', 'airbnb', 'zimmer', 'hütte', 'camping', 'campingplatz', 'zeltplatz', 'stellplatz', 'lodge', 'resort',
    'bungalow', 'herberge', 'jugendherberge', 'guesthouse', 'booking', 'accommodation', 'endreinigung', 'homestay', 'gästehaus',
    'schlafsaal', '=dorm', 'couchsurfing', 'matratzenlager', 'biwak',
  ],
  anreise: [
    'anreise', 'abreise', 'rückreise', 'heimreise', 'flug', 'flight', 'flughafen', 'airport', 'airline', 'lufthansa', 'eurowings',
    'ryanair', 'easyjet', 'condor', 'bahn', 'zug', 'zugticket', 'zugfahrt', 'train', 'fernbus', 'flixbus', 'fähre', 'ferry',
    'gepäck', 'baggage', 'luggage', 'nachtzug', 'nachtbus', 'busreise', 'interrail', 'speedboat', 'überfahrt', 'autozug',
  ],
  transport: [
    'transport', 'taxi', 'cab', 'bolt', 'grab', 'tuktuk', 'tuk', 'rikscha', 'bus', 'busticket', 'busfahrt', 'shuttle', 'transfer',
    'metro', 'subway', 'ubahn', 'sbahn', 'straßenbahn', 'tram', 'nahverkehr', 'fahrkarte', 'fahrschein', 'scooter', 'roller',
    'bike', 'mietrad', 'leihrad', 'fahrrad', '=uber', 'moped', 'tagesticket', 'monatskarte', 'deutschlandticket', 'carsharing',
    'wanderbus', 'postbus', 'fahrradverleih', 'rollerverleih', 'skytrain', 'songthaew', 'longtailboot', 'jeepney', 'limousine',
  ],
  auto: [
    'auto', 'tanken', 'tankstelle', 'benzin', 'diesel', 'sprit', 'fuel', 'gas', 'maut', 'vignette', 'autobahn', 'parken',
    'parkhaus', 'parkplatz', 'parkgebühr', 'parkticket', 'parking', 'mietwagen', 'mietauto', 'leihwagen', 'autovermietung',
    'rental', 'sixt', 'europcar', 'hertz', 'avis', 'waschanlage', 'autowäsche', 'werkstatt', 'reifen', 'ladestation', 'vollkasko',
    'kasko', 'wohnmobil', '=camper', 'motorrad', 'parkschein', 'parkuhr', 'ladesäule', 'stromladen', 'e10', 'motoröl',
    'ölwechsel', 'pannenhilfe', 'abschleppdienst', 'schneekette', 'dachbox', 'tüv', 'kfz', 'kfzsteuer', 'inspektion',
    'mautgebühr', 'tunnelgebühr', 'autoverleih', 'zusatzfahrer', 'navi',
  ],
  essen: [
    'essen', 'abendessen', 'mittagessen', 'frühstück', 'brunch', 'restaurant', 'gasthaus', 'gasthof', 'wirtshaus', 'imbiss',
    'pizza', 'pizzeria', 'pasta', 'burger', 'döner', 'kebab', 'sushi', 'tapas', 'pommes', 'currywurst', 'eis', 'eisdiele',
    'gelato', 'kuchen', 'cafe', 'dinner', 'lunch', 'breakfast', 'snack', 'streetfood', 'takeaway', 'lieferando', 'mcdonalds',
    'kantine', 'mensa', 'brotzeit', 'jause', 'einkehr', 'garküche', 'nachtmarkt', 'curry', 'padthai', 'ramen', 'tacos',
    'nudelsuppe', 'foodcourt', 'drivein', 'raststätte', 'lieferdienst', 'catering', 'buffet', 'partyservice', 'fingerfood',
    'sandwich', 'grillen', 'grillabend', 'torte', 'geburtstagstorte', 'geburtstagskuchen', 'waffeln', 'kaiserschmarrn', 'spätzle',
    'käsespätzle', 'marende', 'hüttenessen', 'mittagstisch', 'kindermenü', '~trinkgeld',
  ],
  lebensmittel: [
    'lebensmittel', 'supermarkt', 'supermarket', 'wochenmarkt', 'minimarkt', 'einkauf', 'einkaufen', 'grocery', 'groceries',
    'edeka', 'rewe', 'aldi', 'lidl', 'penny', 'kaufland', 'migros', 'coop', 'carrefour', 'tesco', '7eleven', 'bäcker', 'bäckerei',
    'brot', 'brötchen', 'obst', 'gemüse', 'metzger', 'fleisch', 'käse', 'milch', 'proviant', 'vorräte', '=netto', '=norma',
    'tegut', 'alnatura', 'hofladen', 'nudeln', '=reis', '=eier', 'müsli', 'keks', 'chips', 'süßigkeiten', 'joghurt', 'salat',
    'würstchen', 'landjäger', 'grillkohle', 'knabberzeug', 'studentenfutter', 'discounter', 'diskonter',
  ],
  getraenke: [
    'getränke', 'drink', 'drinks', 'bier', 'beer', 'wein', 'wine', 'cocktail', 'longdrink', 'bar', 'kneipe', 'pub', 'biergarten',
    'kaffee', 'coffee', 'espresso', 'cappuccino', 'starbucks', 'tee', 'wasser', 'cola', 'saft', 'schnaps', 'aperol', 'sekt',
    'prosecco', '=radler', 'schorle', '=limo', 'limonade', 'smoothie', '=bowle', 'champagner', '=gin', 'gintonic', '=weizen',
    'almdudler', 'kokosnuss', 'feierabendbier', 'kneipentour',
  ],
  aktivitaeten: [
    'aktivität', 'eintritt', 'eintrittskarte', 'entrance', 'museum', 'ausstellung', 'tour', 'führung', 'ausflug', 'sightseeing',
    'rundfahrt', 'bootstour', 'skipass', 'liftpass', 'lift', 'liftkarte', 'seilbahn', 'bergbahn', 'gondel', 'rodelbahn',
    'skikurs', 'skischule', 'kino', 'theater', 'konzert', 'festival', 'show', 'stadion', 'zoo', 'aquarium', 'freizeitpark',
    'wasserpark', 'schwimmbad', 'freibad', 'therme', 'sauna', 'spa', 'massage', 'tauchen', 'schnorcheln', 'surfen', 'surfkurs',
    'kajak', 'kanu', 'rafting', 'klettern', 'kletterhalle', 'minigolf', 'bowling', 'safari', 'guide', 'bergführer', 'tempel',
    'temple', 'wanderung', 'kochkurs', 'tauchkurs', 'tanzkurs', 'trekking', 'nationalpark', 'inselhopping', 'yoga',
    'klettersteig', 'hochseilgarten', 'kletterwald', '=klamm', 'tierpark', 'wildpark', 'streichelzoo', 'legoland', 'disneyland', 'disneyworld', 'erlebnisbad',
    'märchenpark', 'ponyreiten', 'karussell', 'musical', '=oper', 'comedy', 'kabarett', '=club', 'nachtclub', '=disco', '=disko', 'discothek', 'diskothek',
    'karaoke', 'casino', 'kasino', '=lotto', 'billard', '=dart', 'escaperoom', 'spielhalle', 'lasertag', 'shisha', 'kirmes',
    'jahrmarkt', 'volksfest', 'oktoberfest', 'fußball', 'brettspiel', 'kartenspiel', '~party', '~geburtstagsparty', '~feier',
    '~geburtstagsfeier', '~geburtstagsfeiern', '~geburtstagspartys', '~hochzeitsfeier', '~hochzeitsfeiern', '~hochzeitsparty',
    '~hochzeitspartys', '~überraschungsparty', '~überraschungsfeier', 'polterabend', 'junggesellenabschied', '=dj', '=band', 'liveband', 'musiker',
    'zauberer', 'feuerwerk', 'hüpfburg', 'fotobox', 'fotograf', 'saalmiete', 'raummiete', 'freizeitparkticket', 'nationalparkticket',
    'tierparkticket', 'wildparkticket', 'wasserparkticket', 'bowlingbahn', 'minigolfbahn', 'kegelbahn', 'kartbahn',
  ],
  ausruestung: [
    'ausrüstung', 'equipment', 'gear', 'verleih', 'skiverleih', 'leihgebühr', 'ausleihe', 'rucksack', 'zelt', 'schlafsack',
    'isomatte', 'kartusche', 'gaskartusche', 'stirnlampe', 'taschenlampe', 'wanderschuhe', 'wanderstöcke', 'stöcke', 'regenjacke',
    'regenschirm', 'helm', 'neopren', 'schnorchelset', 'decathlon', 'outdoor', 'wanderkarte', 'kompass', 'powerbank', 'adapter',
    'gaskocher', 'steigeisen', 'klettergurt', 'schneeschuhe', 'moskitonetz', 'packsack', 'trinkflasche', 'trinkblase',
    'vorhängeschloss', 'reisehandtuch', 'mikrofaserhandtuch', 'regenhose', 'wanderhose', 'wandersocken', 'stirnband', 'skibrille',
    'taucherbrille', 'schwimmbrille', 'pavillon', 'bierzeltgarnitur', 'bierbank', 'musikanlage',
  ],
  shopping: [
    'shopping', 'shoppingtour', 'einkaufsbummel', 'souvenir', 'andenken', 'kleidung', 'klamotten', 'schuhe', 'shirt', 'tshirt', 'hose', 'jacke',
    'kleid', 'sonnenbrille', 'bücher', 'buchhandlung', 'reiseführer', 'zeitschrift', 'zeitung', 'elektronik', 'kabel',
    'ladekabel', 'handyhülle', 'boutique', 'kosmetik', 'parfum', 'schmuck', 'tasche', 'friseur', 'amazon', 'zalando', '=hm',
    'postkarte', 'armband', 'unterwäsche',
  ],
  haushalt: [
    'haushalt', 'drogerie', 'dm', 'rossmann', 'putzmittel', 'reinigungsmittel', 'spülmittel', 'waschmittel', 'klopapier',
    'toilettenpapier', 'küchenrolle', 'müllbeutel', 'batterie', 'glühbirne', 'miete', 'nebenkosten', 'reinigung', 'wäscherei',
    'waschsalon', 'laundry', 'ikea', 'baumarkt', 'möbel', 'deko', 'heizung', 'rundfunkbeitrag', 'gez', 'müllgebühr', 'wassergebühr', 'putzfrau',
    'putzhilfe', 'handwerker', 'schlüsseldienst', 'werkzeug', 'waschmaschine', 'spülmaschine', 'staubsauger', 'wäsche', 'shampoo',
    'duschgel', 'zahnpasta', 'zahnbürste', 'serviette', 'pappteller', 'kerze', 'partydeko', 'pflanze', 'tierfutter',
    'katzenfutter', 'hundefutter',
  ],
  vertraege: [
    'vertrag', 'versicherung', 'reiseversicherung', 'haftpflicht', 'hausrat', 'rechtsschutz', 'reiserücktritt', 'strom',
    'gasrechnung', 'internet', 'wlan', 'telefon', 'handytarif', 'mobilfunk', 'telekom', 'vodafone', 'simkarte', 'esim', 'sim',
    'roaming', 'datenpaket', 'datenvolumen', 'prepaid', 'netflix', 'spotify', '=disney', 'disneyplus', 'amazonprime', 'abo', 'abonnement',
    'fitnessstudio', 'mitgliedschaft', 'mitgliedsbeitrag', 'jahresbeitrag', 'adac', 'alpenverein',
  ],
  kinder: [
    '~kinder', '~=kind', '~baby', 'babysitter', 'kinderbetreuung', 'kindergarten', 'kinderkrippe', 'kinderclub', 'kinderbett', 'babybett',
    'kindersitz', 'babyschale', 'kinderwagen', 'kindertrage', 'babytrage', 'babyphone', 'babynahrung', 'babybrei', 'babymilch', 'babykleidung',
    'kinderbuch', 'kinderspielzeug', 'windeln', 'feuchttücher', 'schnuller', 'fläschchen',
    'milchpulver', 'buggy', 'spielzeug', 'spielplatz', 'malbuch', 'schwimmflügel', '=lego', '=kita', '=hort', 'tagesmutter', 'schulausflug', 'klassenfahrt',
    'taschengeld', 'kindergeburtstag', 'kinderkleidung',
  ],
  geschenke: [
    'geschenk', 'gift', 'mitbringsel', 'präsent', 'blumen', 'gutschein', 'geburtstag', 'hochzeit', 'spende', 'geschenke',
    'gastgeschenk', 'wichteln', 'glückwunschkarte', 'überraschung',
  ],
  gesundheit: [
    'gesundheit', 'apotheke', 'pharmacy', 'arzt', 'zahnarzt', 'doctor', 'krankenhaus', 'klinik', 'hospital', 'medikament',
    'medizin', 'tabletten', 'pflaster', 'sonnencreme', 'sunscreen', 'mückenspray', 'mückenschutz', 'insektenschutz', 'impfung',
    'physio', 'optiker', '=rezept', 'brille', 'verband', 'bandage', 'zeckenzange', 'magnesium', 'elektrolyte', 'malaria',
    'fiebersaft', 'hustensaft', 'zahnreinigung', 'kinderarzt',
  ],
  gebuehren: [
    '~gebühr', 'automatengebühr', 'autorisierungsgebühr', 'kreditkartengebühr', 'kartengebühr', 'kartenzahlungsgebühr', 'wechselgebühr', 'umtauschgebühr',
    'fremdwährungsgebühr', 'auslandsgebühr', 'auslandseinsatzgebühr', 'abhebegebühr', 'abhebungsgebühr', 'überweisungsgebühr',
    'transfergebühr', 'transaktionsgebühr', 'kontogebühr', 'touristengebühr', 'tourismusgebühr',
    'fee', 'fees', 'kurtaxe', 'ortstaxe', 'touristensteuer', 'citytax', 'steuer', 'visum', 'visa', 'bank', 'abhebung',
    'geldautomat', 'atm', 'provision', 'porto', 'briefmarken', 'toilette', 'wc', 'bußgeld', 'strafzettel', 'strafe',
    'schließfach', 'gepäckaufbewahrung', 'gästekarte', 'hüttentaxe', 'reisepass', 'passfoto', 'personalausweis', 'blitzer',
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

/** Wörter, die vor dem Vergleichen wegfallen: Ohne Umlaut wäre „über“ der Fahrdienst Uber. */
const FUELLWOERTER = new Set(['über', 'ueber']);

/** @param {string} text */
function ohneFuellwoerter(text) {
  return text.normalize('NFC').replace(/[\p{L}\p{N}]+/gu, (wort) => (FUELLWOERTER.has(wort.toLocaleLowerCase('de')) ? ' ' : wort));
}

/** @param {string} text */
function woerter(text) {
  return vereinfacht(text).split(/[^a-z0-9]+/).filter((w) => w !== '');
}

/** Vereinfachte Wörter je Kategorie in der Reihenfolge der Liste. */
const SUCHLISTE = KATEGORIEN.flatMap((k) =>
  (WOERTER[k.id] ?? []).map((eintrag) => {
    const [, zeichen = '', wort = ''] = /^([~=]*)(.*)$/.exec(eintrag) ?? [];
    return { id: k.id, wort: vereinfacht(wort), nurAllein: zeichen.includes('='), allgemein: zeichen.includes('~') };
  }),
);

/**
 * Ob ein Wort der Beschreibung zu einem Suchwort passt.
 * - Bis drei Buchstaben und mit `nurAllein` nur als ganzes Wort („Eis“, aber nicht „Eisenbahn“).
 * - Sonst auch mit Endung („Hotels“) oder als Ende eines zusammengesetzten Worts („Wanderhütte“).
 * - Ab fünf Buchstaben darf der letzte Buchstabe fehlen oder falsch sein („Hote“, „Hotek“).
 * @param {string} wort
 * @param {string} such
 * @param {boolean} nurAllein
 */
function trifft(wort, such, nurAllein) {
  const n = such.length;
  if (n <= 3 || nurAllein) return wort === such;
  if (wort.startsWith(such) || wort.endsWith(such)) return true;
  return n >= 5 && Math.abs(wort.length - n) <= 1 && wort.startsWith(such.slice(0, n - 1));
}

/**
 * Kategorie nur aus den Wörtern der Beschreibung. Das erste Wort mit Treffer zählt; allgemeine Wörter erst, wenn kein anderes passt.
 * Passen in einem Wort mehrere Suchwörter, geht das ganze Wort vor, dann eindeutige vor allgemeinen („Skipassgebühr“ ist ein Skipass),
 * dann, was am Ende steht („Kinderhotel“ ist ein Hotel), dann das längste, bei gleicher Länge das weiter oben in der Liste.
 * Zwei Wörter nebeneinander zählen auch zusammen („SIM Karte“, „Strom laden“).
 * Ohne Treffer „Sonstiges“.
 * @param {string} beschreibung
 * @returns {string} Kennung der Kategorie
 */
export function kategorieAusWoertern(beschreibung) {
  const alle = woerter(ohneFuellwoerter(beschreibung));
  /** @type {string | null} */
  let ausAllgemeinem = null;
  for (const [i, wort] of alle.entries()) {
    const paar = wort + (alle[i + 1] ?? '');
    /** @type {{ id: string, rang: number, laenge: number, allgemein: boolean } | null} */
    let bester = null;
    for (const { id, wort: such, nurAllein, allgemein } of SUCHLISTE) {
      if (such !== paar && !trifft(wort, such, nurAllein)) continue;
      const ganz = such === paar || such === wort;
      const rang = ganz ? 4 : (allgemein ? 0 : 2) + (wort.endsWith(such) ? 1 : 0);
      if (!bester || rang > bester.rang || (rang === bester.rang && such.length > bester.laenge)) bester = { id, rang, laenge: such.length, allgemein };
    }
    if (bester && !bester.allgemein) return bester.id;
    ausAllgemeinem ??= bester?.id ?? null;
  }
  return ausAllgemeinem ?? SONSTIGES;
}

/**
 * Beschreibung in einer Form, in der gleiche Beschreibungen gleich sind, egal wie geschrieben.
 * Leer, wenn nichts Vergleichbares darin steht.
 * @param {string} beschreibung
 */
export function beschreibungVergleichbar(beschreibung) {
  return woerter(beschreibung).join(' ');
}
