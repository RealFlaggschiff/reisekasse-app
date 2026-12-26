// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { istKategorie, KATEGORIEN, kategorie, kategorieAusWoertern, beschreibungVergleichbar } from '../../app/js/kategorien.js';

describe('Liste der Kategorien', () => {
  test('siebzehn Kategorien in fester Reihenfolge, Sonstiges zuletzt', () => {
    assert.deepEqual(
      KATEGORIEN.map((k) => `${k.symbol} ${k.name}`),
      [
        '🏨 Unterkunft', '✈️ Anreise', '🚕 Transport', '⛽ Auto', '🍽️ Restaurant', '🛒 Lebensmittel', '🍻 Getränke', '🎟️ Aktivitäten',
        '🥾 Ausrüstung', '🛍️ Shopping', '🏠 Haushalt', '🛡️ Verträge', '🧸 Kinder', '🎁 Geschenke', '💊 Gesundheit', '💶 Gebühren', '📦 Sonstiges',
      ],
    );
  });

  test('Kennungen sind eindeutig und nur aus Kleinbuchstaben', () => {
    const ids = KATEGORIEN.map((k) => k.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) assert.match(id, /^[a-z]+$/);
  });

  test('fehlende oder unbekannte Kennung zählt als Sonstiges', () => {
    assert.equal(kategorie(undefined).id, 'sonstiges');
    assert.equal(kategorie('').id, 'sonstiges');
    assert.equal(kategorie('gibtsnicht').id, 'sonstiges');
    assert.equal(kategorie('unterkunft').name, 'Unterkunft');
  });

  test('istKategorie kennt nur die Liste', () => {
    assert.equal(istKategorie('essen'), true);
    assert.equal(istKategorie('Essen'), false);
    assert.equal(istKategorie('gibtsnicht'), false);
  });
});

test('jedes Symbol ist farbig', () => {
  // Ohne U+FE0F zeichnen manche Geräte ältere Emoji schwarz-weiß.
  const einfarbig = KATEGORIEN.filter((k) => !/^(\p{Emoji_Presentation}|\p{Emoji}\uFE0F)$/u.test(k.symbol));
  assert.deepEqual(einfarbig.map((k) => k.name), []);
});

describe('Kategorie aus der Beschreibung', () => {
  const faelle = [
    // Beispiele aus dem Plan
    ['Hütte', 'unterkunft'],
    ['Skipass', 'aktivitaeten'],
    // je Kategorie ein typischer Fall
    ['Hotel', 'unterkunft'],
    ['Ferienhaus', 'unterkunft'],
    ['Flug nach Bangkok', 'anreise'],
    ['Taxi', 'transport'],
    ['Tuk-Tuk', 'transport'],
    ['U-Bahn', 'transport'],
    ['Tanken', 'auto'],
    ['Abendessen', 'essen'],
    ['Supermarkt', 'lebensmittel'],
    ['Bier', 'getraenke'],
    ['Museum', 'aktivitaeten'],
    ['Schlafsack', 'ausruestung'],
    ['Souvenirs', 'shopping'],
    ['Waschmittel', 'haushalt'],
    ['Geschenk für Oma', 'geschenke'],
    ['Apotheke', 'gesundheit'],
    ['Kurtaxe', 'gebuehren'],
    // englische Wörter
    ['Dinner', 'essen'],
    ['groceries', 'lebensmittel'],
    ['Parking', 'auto'],
    // Groß- und Kleinschreibung
    ['HOTEL', 'unterkunft'],
    ['pizza', 'essen'],
    // Umlaute in allen Schreibweisen
    ['Huette', 'unterkunft'],
    ['Hutte', 'unterkunft'],
    ['Frühstück', 'essen'],
    ['Fruehstueck', 'essen'],
    ['Fähre', 'anreise'],
    ['Faehre', 'anreise'],
    ['Straßenbahn', 'transport'],
    ['Strassenbahn', 'transport'],
    ['Café', 'essen'],
    // Tippfehler am Wortende und angehängte Endungen
    ['Hote', 'unterkunft'],
    ['Hotek', 'unterkunft'],
    ['Pizzaa', 'essen'],
    ['Hotels', 'unterkunft'],
    ['Hütten', 'unterkunft'],
    // zusammengesetzte Wörter
    ['Wanderhütte', 'unterkunft'],
    ['Mittagessen', 'essen'],
    ['Busticket', 'transport'],
    ['Seilbahn', 'aktivitaeten'],
    // mehrere Treffer: das erste Wort mit Treffer zählt
    ['Taxi zum Flughafen', 'transport'],
    ['Bier im Hotel', 'getraenke'],
    ['Hotel mit Frühstück', 'unterkunft'],
    // kurze Wörter nur als ganzes Wort
    ['Eis', 'essen'],
    ['Eisenbahnmuseum', 'aktivitaeten'],
    ['Bar', 'getraenke'],
    ['Bargeld', 'sonstiges'],
    // ohne Treffer
    ['', 'sonstiges'],
    ['   ', 'sonstiges'],
    ['xyz', 'sonstiges'],
    ['Für Anna', 'sonstiges'],
    ['12,50 €', 'sonstiges'],
    ['<script>', 'sonstiges'],
  ];
  for (const [beschreibung, erwartet] of faelle) {
    test(`„${beschreibung}“ → ${erwartet}`, () => {
      assert.equal(kategorieAusWoertern(beschreibung), erwartet);
    });
  }

  /** Typische Ausgaben auf Reisen mit Rucksack, Mietauto und Kind, im Alltag, bei Festen und beim Wandern. @type {Record<string, string>} */
  const typisch = {
    unterkunft: 'Homestay, Gästehaus, Schlafsaal, Dorm, Couchsurfing, Matratzenlager, Biwak, Hüttenübernachtung, Berghütte',
    anreise: 'Nachtzug, Nachtbus, Busreise, Interrail, Speedboat, Überfahrt, Autofähre',
    transport: 'Uber, Moped, Motorroller, Skytrain, Tagesticket, Monatskarte, Deutschlandticket, Carsharing, Wanderbus, Gepäcktransport',
    auto: 'Vollkasko, Wohnmobil, Camper, Motorrad, Parkschein, Parkuhr, Ladesäule, Strom laden, Super E10, Pannenhilfe, Schneeketten, TÜV, Mautgebühr, Tunnelgebühr, KFZ-Steuer, Mietwagen Versicherung',
    essen: 'Garküche, Nachtmarkt, Curry, Pad Thai, Nudelsuppe, Food Court, Raststätte, Lieferdienst, Catering, Buffet, Torte, Geburtstagstorte, Kaiserschmarrn, Käsespätzle, Hüttenessen, Kindermenü, Trinkgeld',
    lebensmittel: 'Netto, Norma, Nudeln, Reis, Eier, Müsliriegel, Kekse, Chips, Würstchen, Grillkohle, Grillfleisch, Studentenfutter',
    getraenke: 'Radler, Apfelschorle, Limo, Smoothie, Bowle, Champagner, Gin, Glühwein, Feierabendbier',
    aktivitaeten: 'Kochkurs, Tauchkurs, Trekking, Nationalpark, Yoga, Klettersteig, Hochseilgarten, Tierpark, Club, Party, Silvesterparty, Weihnachtsfeier, Geburtstagsfeier, Karaoke, Casino, Billard, Bowling, Escape Room, Kirmes, Oper, DJ, Band, Feuerwerk, Hüpfburg, Saalmiete, Kino, Konzert',
    ausruestung: 'Gaskocher, Steigeisen, Klettergurt, Moskitonetz, Packsack, Trinkflasche, Pavillon, Bierzeltgarnitur, Schneeschuhe, Regenhose, Skibrille',
    shopping: 'Friseur, Amazon, Zalando, H&M, Postkarten, Sonnenbrille, Unterwäsche, Armband',
    haushalt: 'Miete, Heizung, Rundfunkbeitrag, Müllgebühr, Putzfrau, Handwerker, Werkzeug, Tierfutter, Shampoo, Zahnpasta, Servietten, Partydeko, Wäsche',
    vertraege: 'Versicherung, Reiseversicherung, Haftpflicht, Reiserücktritt, SIM-Karte, SIM Karte, eSIM, Roaming, WLAN, Datenpaket, Handyvertrag, Handytarif, Strom, Internet, Netflix, Spotify, Disney Plus, Amazon Prime, Abo, Fitnessstudio, ADAC, Alpenverein',
    kinder: 'Windeln, Feuchttücher, Babynahrung, Babybrei, Milchpulver, Schnuller, Kinderwagen, Kindersitz, Babybett, Babysitter, Kinderbetreuung, Kinderkleidung, Kindergeburtstag, Spielzeug, Indoorspielplatz, Malbuch, Kita, Schulausflug, Taschengeld',
    geschenke: 'Gastgeschenke, Hochzeitsgeschenk, Wichteln, Glückwunschkarte, Geburtstagsgeschenk',
    gesundheit: 'Rezept, Brille, Zeckenzange, Magnesium, Elektrolyte, Fiebersaft, Zahnreinigung, Kinderarzt, Verband, Blasenpflaster',
    gebuehren: 'Schließfach, Gepäckaufbewahrung, Gästekarte, Hüttentaxe, Reisepass, Passfoto, Blitzer, Visum',
    // Fangen nur so an oder hören so auf wie ein kurzes Wort aus der Liste.
    sonstiges: 'Reisekosten, Normal, Nettobetrag, Überweisung, Rezeption, Operation, Klammern, Leier',
  };
  for (const [erwartet, liste] of Object.entries(typisch)) {
    test(`typische Ausgaben → ${erwartet}`, () => {
      const falsch = liste.split(', ').filter((b) => kategorieAusWoertern(b) !== erwartet).map((b) => `${b} → ${kategorieAusWoertern(b)}`);
      assert.deepEqual(falsch, []);
    });
  }

  /** Was leicht in die falsche Kategorie rutscht, je Grund. @type {Record<string, Record<string, string>>} */
  const verwechselbar = {
    '„über“ ist nicht der Fahrdienst': {
      unterkunft: 'Über Airbnb gebucht, Ueber Airbnb gebucht, U\u0308ber Airbnb gebucht, Rechnung über Hotel',
      auto: 'Über Nacht Parken',
      transport: 'Uber, UBER zum Strand, Abends Uber',
      sonstiges: 'Über, Überweisung',
    },
    'ein Freizeitpark ist kein Abo': {
      aktivitaeten: 'Disneyland, Disneyland Paris, Disneyland Tickets, Disney World',
      vertraege: 'Disney Plus, Disney+, Disney',
    },
    'im zusammengesetzten Wort zählt, was hinten steht': {
      unterkunft: 'Alpenvereinshütte, Kinderhotel',
      shopping: 'Fußballschuhe, Telefonkabel',
      essen: 'Kinderessen, Geburtstagsessen',
      vertraege: 'Mietwagenversicherung, Alpenverein',
      kinder: 'Kinderticket, Kinderwagen',
      aktivitaeten: 'Seilbahn, Eisenbahnmuseum, Fußball',
    },
    'allgemeine Wörter zählen nur, wenn sonst nichts passt': {
      transport: 'Trinkgeld Taxi',
      unterkunft: 'Trinkgeld Hotel, Feier Hotel',
      getraenke: 'Party Getränke',
      essen: 'Feierabend Essen, Kinder Eis, Weihnachtsfeier Essen, Trinkgeld, Trinkgeld für Anna',
      aktivitaeten: 'Kinder Eintritt, Party, Feier bei Anna, Party Kinder',
      kinder: 'Kinder, Kinder Party, Etwas für das Kind',
    },
    'Gebühr und Verleih gehören zu dem, wofür man zahlt': {
      auto: 'Parkhausgebühr, Parkplatzgebühr, Autobahngebühr, Mietwagengebühr, Autoverleih',
      unterkunft: 'Campinggebühr, Stellplatzgebühr, Hotelgebühr',
      aktivitaeten: 'Eintrittsgebühr, Skipassgebühr, Museumsgebühr',
      anreise: 'Flughafengebühr, Gepäckgebühr',
      transport: 'Fahrradverleih, Rollerverleih',
      ausruestung: 'Skiverleih, Verleih',
      gebuehren: 'Gebühr, Visagebühr, Bearbeitungsgebühr',
    },
    'das Wortende täuscht nicht über den Kauf': {
      aktivitaeten: 'Freizeitparkticket, Nationalparkticket, Tierparkticket, Bowlingbahn, Minigolfbahn, Kegelbahn',
      shopping: 'Shoppingtour',
      getraenke: 'Kneipentour',
      auto: 'Parkticket',
      anreise: 'Eisenbahn, Bahn',
    },
    'allgemeine Wörter weichen auch im selben Wort': {
      essen: 'Pizzaparty, Restaurantfeier',
      unterkunft: 'Hotelparty, Hüttenparty',
      getraenke: 'Kneipenparty',
      aktivitaeten: 'Geburtstagsparty, Geburtstagsfeier, Hochzeitsfeier, Strandparty',
    },
    'Feste sind Aktivitäten, auch in der Mehrzahl, außer man zahlt etwas anderes': {
      aktivitaeten: 'Hochzeitsparty, Hochzeitsfeiern, Geburtstagspartys, Geburtstagsfeiern, Überraschungsparty, Kinderparty',
      essen: 'Geburtstagsfeier Restaurant, Hochzeitsparty Catering',
      geschenke: 'Hochzeit, Geburtstag Anna, Geburtstagsgeschenk',
    },
    'Ausgaben für Kinder sind eindeutig': {
      kinder: 'Babysitter Restaurant, Kinderbetreuung im Hotel, Kinderbett Hotel, Babynahrung Tankstelle, Kinderbuch Museum, Kindersitz Mietwagen, Kinderwagen Hotel, Baby, Babys, Kinder, Kinderkram',
      essen: 'Baby Brunch, Kindern Eis',
      unterkunft: 'Kinder Hotel, Kinderhotel',
      aktivitaeten: 'Kinderkarussell, Kindereintritt',
    },
    'Kinderpreise gehören zu dem, wofür man zahlt': {
      essen: 'Kinderteller Restaurant, Kinderportion Pizzeria',
      aktivitaeten: 'Kinderticket Zoo, Kinderkarte Museum',
      anreise: 'Kinderticket Bahn, Kinderticket Flug',
      transport: 'Kinderticket Bus',
      lebensmittel: 'Kinderschokolade Rewe, Babybel Rewe',
    },
    'Bankgebühren und Abgaben bleiben Gebühren, egal was sonst dasteht': {
      gebuehren: 'Automatengebühr, Autorisierungsgebühr, Touristengebühr, Tourismusgebühr, Transfergebühr, Automatengebühren, Kreditkartengebühr Restaurant, Kreditkartengebühr Hotel, Wechselgebühr Flughafen, Abhebegebühr Supermarkt, Auslandsgebühr Tankstelle',
      haushalt: 'Wassergebühr, Müllgebühr',
      unterkunft: 'Stornogebühr Hotel, Gebühr Hotel',
    },
    'ein Discounter ist keine Disco': {
      lebensmittel: 'Discounter, Diskonter',
      aktivitaeten: 'Disco, Disko, Diskothek, Discothek, Eintritt Disco',
    },
  };
  for (const [grund, erwartungen] of Object.entries(verwechselbar)) {
    test(grund, () => {
      const falsch = Object.entries(erwartungen).flatMap(([erwartet, liste]) =>
        liste.split(', ').filter((b) => kategorieAusWoertern(b) !== erwartet).map((b) => `${b} → ${kategorieAusWoertern(b)} statt ${erwartet}`),
      );
      assert.deepEqual(falsch, []);
    });
  }

  test('sehr lange Beschreibung geht schnell und findet das erste Treffer-Wort', () => {
    const lang = `${'blabla '.repeat(1000)}Hotel`;
    const start = performance.now();
    assert.equal(kategorieAusWoertern(lang), 'unterkunft');
    assert.ok(performance.now() - start < 200);
  });
});

describe('Beschreibungen vergleichen', () => {
  test('Groß- und Kleinschreibung, Umlaute und Leerzeichen spielen keine Rolle', () => {
    assert.equal(beschreibungVergleichbar('  Tuk-Tuk  zum  Markt '), beschreibungVergleichbar('tuk-tuk zum markt'));
    assert.equal(beschreibungVergleichbar('Hütte'), beschreibungVergleichbar('HUETTE'));
  });

  test('andere Wörter bleiben verschieden', () => {
    assert.notEqual(beschreibungVergleichbar('Taxi'), beschreibungVergleichbar('Taxe'));
  });
});
