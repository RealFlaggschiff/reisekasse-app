// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { istKategorie, KATEGORIEN, kategorie, kategorieAusWoertern, beschreibungVergleichbar } from '../../app/js/kategorien.js';

describe('Liste der Kategorien', () => {
  test('fünfzehn Kategorien in fester Reihenfolge, Sonstiges zuletzt', () => {
    assert.deepEqual(
      KATEGORIEN.map((k) => `${k.symbol} ${k.name}`),
      [
        '🏨 Unterkunft', '✈️ Anreise', '🚕 Transport', '⛽ Auto', '🍽 Essen gehen', '🛒 Lebensmittel', '🍻 Getränke', '🎟 Aktivitäten',
        '🥾 Ausrüstung', '🛍 Shopping', '🏠 Haushalt', '🎁 Geschenke', '💊 Gesundheit', '💶 Gebühren', '📦 Sonstiges',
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
