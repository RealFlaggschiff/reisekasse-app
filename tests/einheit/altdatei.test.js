// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { altdateiPruefen, ImportFehler, reiseNameVorschlagen, waehrungVorschlagen } from '../../app/js/altdatei.js';

/** @typedef {import('../../app/js/altdatei.js').AltRoh} AltRoh */

/**
 * @param {Partial<AltRoh['buchungen'][number]>} [felder]
 * @returns {AltRoh['buchungen'][number]}
 */
function buchung(felder) {
  return { von: 'Mia', text: 'Fähre', betrag: '48.5', waehrung: '€', zeitpunkt: 'Jul 3, 2024 9:07:00 AM', art: '0', fuer: [], ...felder };
}

/**
 * @param {Partial<AltRoh>} [felder]
 * @returns {AltRoh}
 */
function datei(felder) {
  return {
    basis: '€',
    waehrungen: [{ name: '€', wert: '1.0' }, { name: 'Kronen', wert: '11.25' }],
    personen: ['Mia', 'Jonas', 'Lena'],
    buchungen: [buchung({})],
    ...felder,
  };
}

/** @param {Partial<AltRoh['buchungen'][number]>} felder */
const eine = (felder) => altdateiPruefen(datei({ buchungen: [buchung(felder)] }));

describe('Datei der alten App prüfen', () => {
  test('Personen, Basiswährung und Ausgabe; ohne Empfänger gilt sie für alle', () => {
    const d = altdateiPruefen(datei({}));
    assert.deepEqual(d.personen, ['Mia', 'Jonas', 'Lena']);
    assert.equal(d.basis, '€');
    assert.deepEqual(d.buchungen, [
      { von: 'Mia', fuer: ['Mia', 'Jonas', 'Lena'], beschreibung: 'Fähre', betrag: '48.5', waehrung: '€', kurs: '1', datum: '2024-07-03', zeit: '09:07' },
    ]);
    assert.deepEqual(d.uebersprungen, []);
  });

  test('Empfänger einschränken, doppelte zählen einmal, Reihenfolge wie bei den Personen', () => {
    assert.deepEqual(eine({ fuer: ['Lena', 'Jonas', 'Lena'] }).buchungen[0]?.fuer, ['Jonas', 'Lena']);
  });

  test('nur benutzte Währungen neben der Basiswährung, mit ihrem Kurs', () => {
    assert.deepEqual(altdateiPruefen(datei({})).waehrungen, []);
    const d = eine({ waehrung: 'Kronen', betrag: '225.0' });
    assert.deepEqual(d.waehrungen, [{ name: 'Kronen', kurs: '11.25' }]);
    assert.equal(d.buchungen[0]?.kurs, '11.25');
  });

  test('ist die Basiswährung nicht der Euro, werden die Kurse auf sie bezogen', () => {
    const d = altdateiPruefen(datei({ basis: 'Franken', waehrungen: [{ name: '€', wert: '1.0' }, { name: 'Franken', wert: '0.8' }], buchungen: [buchung({ waehrung: '€' })] }));
    assert.deepEqual(d.waehrungen, [{ name: '€', kurs: '1.25' }]);
  });

  test('fehlt der Kurs einer Basiswährung, die nicht der Euro ist, wird nicht 1:1 gerechnet (R3)', () => {
    const d = altdateiPruefen(datei({ basis: 'Fr', waehrungen: [{ name: '€', wert: '1.0' }], buchungen: [buchung({ waehrung: 'Fr', text: 'gut' }), buchung({})] }));
    assert.deepEqual(d.buchungen.map((b) => b.beschreibung), ['gut']);
    assert.deepEqual(d.uebersprungen, [{ beschreibung: 'Fähre', grund: 'Kurs von „€“ zu „Fr“ fehlt oder ist ungültig' }]);
  });

  test('fehlt nur der Kurs des Euro als Basiswährung, ist er 1', () => {
    const d = altdateiPruefen(datei({ waehrungen: [{ name: 'Kronen', wert: '11.25' }], buchungen: [buchung({ waehrung: 'Kronen' })] }));
    assert.deepEqual(d.waehrungen, [{ name: 'Kronen', kurs: '11.25' }]);
  });

  test('Kurs mit sehr vielen Stellen wird auf zwölf gültige gerundet, nicht verworfen', () => {
    const d = altdateiPruefen(datei({ waehrungen: [{ name: '€', wert: '1.0' }, { name: 'Dollar', wert: '0.8928571428571429' }], buchungen: [buchung({ waehrung: 'Dollar' })] }));
    assert.deepEqual(d.waehrungen, [{ name: 'Dollar', kurs: '0.892857142857' }]);
    assert.deepEqual(d.uebersprungen, []);
  });

  const zeitpunkte = [
    ['Jan 1, 2024 12:00:00 AM', '2024-01-01', '00:00'],
    ['Dec 31, 2023 12:59:59 PM', '2023-12-31', '12:59'],
    ['Feb 29, 2024 11:05:00 PM', '2024-02-29', '23:05'],
    ['Jul 3, 2024, 9:07:00\u202fAM', '2024-07-03', '09:07'],
  ];
  for (const [zeitpunkt, datum, zeit] of zeitpunkte) {
    test(`Zeitpunkt „${zeitpunkt}“`, () => {
      const b = eine({ zeitpunkt }).buchungen[0];
      assert.deepEqual([b?.datum, b?.zeit], [datum, zeit]);
    });
  }

  const betraege = [
    ['12.34', '12.34'],
    ['125.0', '125'],
    ['1.25E7', '12500000'],
    ['1.23456789E7', '12345678.9'],
    ['0.05', '0.05'],
  ];
  for (const [text, erwartet] of betraege) {
    test(`Betrag „${text}“`, () => assert.equal(eine({ betrag: text }).buchungen[0]?.betrag, erwartet));
  }

  for (const text of ['0.0', '0']) {
    test(`Betrag „${text}“ ist ein Platzhalter und bleibt erhalten`, () => {
      const d = eine({ betrag: text });
      assert.equal(d.buchungen[0]?.betrag, '0');
      assert.deepEqual(d.uebersprungen, []);
    });
  }

  const unbrauchbar = [
    { name: 'Datum in anderem Format', felder: { zeitpunkt: '3.7.2024 09:07' }, grund: /Datum/ },
    { name: 'Tag, den es nicht gibt', felder: { zeitpunkt: 'Feb 30, 2024 9:07:00 AM' }, grund: /Datum/ },
    { name: 'Stunde 13 mit PM', felder: { zeitpunkt: 'Jul 3, 2024 13:07:00 PM' }, grund: /Datum/ },
    { name: 'negativer Betrag', felder: { betrag: '-5.0' }, grund: /Betrag/ },
    { name: 'Betrag kein Zahl', felder: { betrag: 'NaN' }, grund: /Betrag/ },
    { name: 'Betrag leer', felder: { betrag: '' }, grund: /Betrag/ },
    { name: 'unbekannter Zahler', felder: { von: 'Tom' }, grund: /Tom/ },
    { name: 'unbekannter Empfänger', felder: { fuer: ['Mia', 'Tom'] }, grund: /Tom/ },
    { name: 'unbekannte Währung', felder: { waehrung: 'Taler' }, grund: /Taler/ },
    { name: 'unbekannte Art', felder: { art: '1' }, grund: /Art/ },
  ];
  for (const { name, felder, grund } of unbrauchbar) {
    test(`übersprungen und gemeldet: ${name}`, () => {
      const d = altdateiPruefen(datei({ buchungen: [buchung({ text: 'gut' }), buchung({ text: 'Kaputt', ...felder })] }));
      assert.deepEqual(d.buchungen.map((b) => b.beschreibung), ['gut']);
      assert.equal(d.uebersprungen.length, 1);
      assert.equal(d.uebersprungen[0]?.beschreibung, 'Kaputt');
      assert.match(d.uebersprungen[0]?.grund ?? '', grund);
    });
  }

  test('Währung mit unbrauchbarem Kurs: ihre Ausgaben werden übersprungen', () => {
    const d = altdateiPruefen(datei({ waehrungen: [{ name: '€', wert: '1.0' }, { name: 'Kronen', wert: '0.0' }], buchungen: [buchung({}), buchung({ waehrung: 'Kronen' })] }));
    assert.equal(d.buchungen.length, 1);
    assert.match(d.uebersprungen[0]?.grund ?? '', /Kurs/);
  });

  test('lange Beschreibungen werden gekürzt und gezählt, Leerraum bereinigt', () => {
    const d = altdateiPruefen(datei({ buchungen: [buchung({ text: 'ä'.repeat(140) }), buchung({ text: '  zwei \n Wörter ' }), buchung({ text: '' })] }));
    assert.equal(d.buchungen[0]?.beschreibung.length, 100);
    assert.ok(d.buchungen[0]?.beschreibung.endsWith('…'));
    assert.equal(d.gekuerzt, 1);
    assert.deepEqual(d.buchungen.slice(1).map((b) => b.beschreibung), ['zwei Wörter', '']);
  });

  test('beim Kürzen bleibt ein Emoji ganz oder fällt weg', () => {
    assert.equal(eine({ text: `${'a'.repeat(98)}🍕🍕` }).buchungen[0]?.beschreibung, `${'a'.repeat(98)}…`);
    assert.equal(eine({ text: `${'a'.repeat(97)}🍕🍕` }).buchungen[0]?.beschreibung, `${'a'.repeat(97)}🍕…`);
  });

  const abgelehnt = [
    { name: 'keine Personen', felder: { personen: [] }, meldung: /keine Personen/ },
    { name: 'Name leer', felder: { personen: ['Mia', ' '] }, meldung: /ohne Namen/ },
    { name: 'Name doppelt', felder: { personen: ['Mia', 'mia '] }, meldung: /doppelt/ },
    { name: 'keine Ausgaben', felder: { buchungen: [] }, meldung: /keine Ausgaben/ },
    { name: 'keine Basiswährung', felder: { basis: '' }, meldung: /Basiswährung/ },
  ];
  for (const { name, felder, meldung } of abgelehnt) {
    test(`abgelehnt: ${name}`, () => {
      assert.throws(() => altdateiPruefen(datei(felder)), (f) => f instanceof ImportFehler && meldung.test(f.message));
    });
  }
});

describe('Vorschläge für den Import', () => {
  const waehrungen = [
    ['€', 'EUR'], ['Euro', 'EUR'], ['$', 'USD'], ['Dollar', 'USD'], ['£', 'GBP'], ['Pfund', 'GBP'], ['Franken', 'CHF'], ['Fr.', 'CHF'],
    ['Baht', 'THB'], ['฿', 'THB'], ['thb', 'THB'], ['Forint', 'HUF'], ['Norwegische Krone', 'NOK'],
    // Mehrdeutig oder unbekannt: lieber fragen als raten.
    ['Krone', ''], ['Qx', ''], ['', ''], ['DEM', 'DEM'], ['Kuna', 'HRK'], ['HRK', 'HRK'], ['Lew', 'BGN'], ['constructor', ''],
    // Steckt nur mitten in einem Land (Barbados) oder passt zu mehreren.
    ['Bar', ''], ['Lei', ''], ['Mark', ''],
  ];
  for (const [name, code] of waehrungen) {
    test(`Währung „${name}“ → ${code || 'nachfragen'}`, () => assert.equal(waehrungVorschlagen(name ?? ''), code));
  }

  const namen = [
    ['Trip_Norwegen.xml', 'Norwegen'], ['Trip_Bella_Italia.xml', 'Bella Italia'], ['Trip_Norwegen (1).xml', 'Norwegen'],
    ['trip_rom.XML', 'rom'], ['Meine Reise.xml', 'Meine Reise'], ['Trip_.xml', ''], [`Trip_${'x'.repeat(80)}.xml`, 'x'.repeat(60)],
    [`Trip_${'x'.repeat(59)}🍕.xml`, 'x'.repeat(59)],
  ];
  for (const [dateiname, erwartet] of namen) {
    test(`Reisename aus „${dateiname?.slice(0, 30)}“`, () => assert.equal(reiseNameVorschlagen(dateiname ?? ''), erwartet));
  }
});
