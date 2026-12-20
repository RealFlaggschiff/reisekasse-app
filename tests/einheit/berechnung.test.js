// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  anteileBerechnen,
  ausgabenSumme,
  ausgleichBerechnen,
  RechenFehler,
  saldenBerechnen,
} from '../../app/js/berechnung.js';

const REIHENFOLGE = ['anna', 'ben', 'carla'];
const REISE = { id: 'r1', personenIds: REIHENFOLGE };

/**
 * Baut eine Buchung mit allen Feldern, die die Berechnung liest.
 * @param {Partial<import('../../app/js/berechnung.js').Buchung>} felder
 * @returns {import('../../app/js/berechnung.js').Buchung}
 */
function buchung(felder) {
  return {
    reiseId: 'r1',
    art: 'ausgabe',
    betragBasis: 0,
    bezahltVon: 'anna',
    fuerPersonen: REIHENFOLGE,
    deleted: false,
    ...felder,
  };
}

/** Pseudozufall mit festem Startwert, damit Tests reproduzierbar sind. */
function zufall(startwert = 42) {
  let s = startwert;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

describe('anteileBerechnen', () => {
  const faelle = [
    { name: 'gleichmäßig ohne Rest', betrag: 900, fuer: REIHENFOLGE, erwartet: { anna: 300, ben: 300, carla: 300 } },
    { name: 'Restcents nach Reihenfolge', betrag: 1000, fuer: REIHENFOLGE, erwartet: { anna: 334, ben: 333, carla: 333 } },
    { name: 'zwei Restcents', betrag: 1001, fuer: REIHENFOLGE, erwartet: { anna: 334, ben: 334, carla: 333 } },
    { name: 'Reihenfolge der Reise, nicht der Auswahl', betrag: 1001, fuer: ['carla', 'anna'], erwartet: { anna: 501, carla: 500 } },
    { name: 'eine Person', betrag: 1234, fuer: ['ben'], erwartet: { ben: 1234 } },
    { name: 'ein Cent auf drei', betrag: 1, fuer: REIHENFOLGE, erwartet: { anna: 1, ben: 0, carla: 0 } },
    { name: 'null', betrag: 0, fuer: REIHENFOLGE, erwartet: { anna: 0, ben: 0, carla: 0 } },
    { name: 'negativ spiegelbildlich', betrag: -1000, fuer: REIHENFOLGE, erwartet: { anna: -334, ben: -333, carla: -333 } },
    {
      name: 'sehr großer Betrag',
      betrag: 9_007_199_254_740_990,
      fuer: REIHENFOLGE,
      erwartet: { anna: 3_002_399_751_580_330, ben: 3_002_399_751_580_330, carla: 3_002_399_751_580_330 },
    },
  ];
  for (const { name, betrag, fuer, erwartet } of faelle) {
    test(name, () => {
      assert.deepEqual(Object.fromEntries(anteileBerechnen(betrag, fuer, REIHENFOLGE)), erwartet);
    });
  }

  test('Summe der Anteile stimmt immer exakt', () => {
    const z = zufall();
    const personen = Array.from({ length: 12 }, (_, i) => `p${i}`);
    for (let i = 0; i < 2000; i++) {
      const betrag = Math.floor(z() * 10_000_000) - 1_000_000;
      const anzahl = 1 + Math.floor(z() * personen.length);
      const fuer = personen.slice(0, anzahl);
      const anteile = [...anteileBerechnen(betrag, fuer, personen).values()];
      assert.equal(anteile.reduce((a, b) => a + b, 0), betrag);
      assert.ok(Math.max(...anteile) - Math.min(...anteile) <= 1, 'Anteile weichen um mehr als einen Cent ab');
    }
  });

  const fehlerfaelle = [
    { name: 'keine Personen', betrag: 100, fuer: [] },
    { name: 'Person doppelt', betrag: 100, fuer: ['anna', 'anna'] },
    { name: 'Person nicht in der Reise', betrag: 100, fuer: ['anna', 'dora'] },
    { name: 'Kommazahl', betrag: 10.5, fuer: ['anna'] },
    { name: 'keine Zahl', betrag: Number.NaN, fuer: ['anna'] },
    { name: 'zu groß für genaue Ganzzahl', betrag: 2 ** 53, fuer: ['anna'] },
  ];
  for (const { name, betrag, fuer } of fehlerfaelle) {
    test(`Fehler: ${name}`, () => {
      assert.throws(() => anteileBerechnen(betrag, fuer, REIHENFOLGE), RechenFehler);
    });
  }
});

describe('saldenBerechnen', () => {
  test('Zahlender liegt vorne, alle anderen hinten', () => {
    const salden = saldenBerechnen(REISE, [buchung({ betragBasis: 3000 })]);
    assert.deepEqual(Object.fromEntries(salden), { anna: 2000, ben: -1000, carla: -1000 });
  });

  test('Restcents gehen in die Salden ein, Summe bleibt null', () => {
    const salden = saldenBerechnen(REISE, [buchung({ betragBasis: 1000, bezahltVon: 'carla' })]);
    assert.deepEqual(Object.fromEntries(salden), { anna: -334, ben: -333, carla: 667 });
  });

  test('Ausgabe für eine Person', () => {
    const salden = saldenBerechnen(REISE, [buchung({ betragBasis: 500, bezahltVon: 'anna', fuerPersonen: ['ben'] })]);
    assert.deepEqual(Object.fromEntries(salden), { anna: 500, ben: -500, carla: 0 });
  });

  test('Ausgabe nur für sich selbst ändert nichts', () => {
    const salden = saldenBerechnen(REISE, [buchung({ betragBasis: 500, fuerPersonen: ['anna'] })]);
    assert.deepEqual(Object.fromEntries(salden), { anna: 0, ben: 0, carla: 0 });
  });

  test('gelöschte Ausgaben und andere Reisen zählen nicht', () => {
    const salden = saldenBerechnen(REISE, [
      buchung({ betragBasis: 3000, deleted: true }),
      buchung({ betragBasis: 3000, reiseId: 'r2' }),
    ]);
    assert.deepEqual(Object.fromEntries(salden), { anna: 0, ben: 0, carla: 0 });
  });

  test('Zahlung gleicht den Saldo aus', () => {
    const salden = saldenBerechnen(REISE, [
      buchung({ betragBasis: 3000 }),
      buchung({ art: 'zahlung', betragBasis: 1000, bezahltVon: 'ben', fuerPersonen: ['anna'] }),
      buchung({ art: 'zahlung', betragBasis: 1000, bezahltVon: 'carla', fuerPersonen: ['anna'] }),
    ]);
    assert.deepEqual(Object.fromEntries(salden), { anna: 0, ben: 0, carla: 0 });
  });

  test('Reise ohne Buchungen hat nur Nullsalden', () => {
    assert.deepEqual(Object.fromEntries(saldenBerechnen(REISE, [])), { anna: 0, ben: 0, carla: 0 });
  });

  test('Zahlender, der nicht zur Reise gehört, ist ein Fehler', () => {
    assert.throws(() => saldenBerechnen(REISE, [buchung({ betragBasis: 100, bezahltVon: 'dora' })]), RechenFehler);
  });

  test('Summe der Salden ist bei vielen Buchungen immer null', () => {
    const z = zufall(7);
    const personen = Array.from({ length: 9 }, (_, i) => `p${i}`);
    const buchungen = Array.from({ length: 500 }, () =>
      buchung({
        betragBasis: 1 + Math.floor(z() * 100_000),
        bezahltVon: personen[Math.floor(z() * personen.length)],
        fuerPersonen: personen.filter(() => z() < 0.6).concat(personen[0] ?? '').filter((p, i, a) => a.indexOf(p) === i),
        art: z() < 0.1 ? 'zahlung' : 'ausgabe',
      }),
    );
    const salden = saldenBerechnen({ id: 'r1', personenIds: personen }, buchungen);
    assert.equal([...salden.values()].reduce((a, b) => a + b, 0), 0);
  });
});

describe('ausgabenSumme', () => {
  test('zählt nur nicht gelöschte Ausgaben, keine Zahlungen', () => {
    assert.equal(
      ausgabenSumme(REISE, [
        buchung({ betragBasis: 1000 }),
        buchung({ betragBasis: 250 }),
        buchung({ betragBasis: 9999, deleted: true }),
        buchung({ betragBasis: 5000, art: 'zahlung', bezahltVon: 'ben', fuerPersonen: ['anna'] }),
        buchung({ betragBasis: 7000, reiseId: 'r2' }),
      ]),
      1250,
    );
  });
});

describe('ausgleichBerechnen', () => {
  /**
   * Wendet die Überweisungen an und prüft, dass danach alle bei null stehen.
   * @param {Record<string, number>} salden
   * @param {{ von: string, an: string, betrag: number }[]} ueberweisungen
   */
  function pruefeAusgeglichen(salden, ueberweisungen) {
    const rest = { ...salden };
    for (const { von, an, betrag } of ueberweisungen) {
      assert.ok(Number.isSafeInteger(betrag) && betrag > 0, `ungültiger Betrag ${betrag}`);
      assert.notEqual(von, an);
      rest[von] = (rest[von] ?? 0) + betrag;
      rest[an] = (rest[an] ?? 0) - betrag;
    }
    for (const [person, wert] of Object.entries(rest)) assert.equal(wert, 0, `${person} steht nicht bei null`);
  }

  test('alle bei null: keine Überweisung', () => {
    assert.deepEqual(ausgleichBerechnen(new Map([['anna', 0], ['ben', 0]]), ['anna', 'ben']), []);
  });

  test('einer hat für alle bezahlt: zwei Überweisungen an ihn', () => {
    const salden = { anna: 2000, ben: -1000, carla: -1000 };
    const ergebnis = ausgleichBerechnen(new Map(Object.entries(salden)), REIHENFOLGE);
    assert.deepEqual(ergebnis, [
      { von: 'ben', an: 'anna', betrag: 1000 },
      { von: 'carla', an: 'anna', betrag: 1000 },
    ]);
  });

  test('findet weniger Überweisungen als der einfache Weg', () => {
    // Zwei getrennte Gruppen: a, b, c gleichen sich unter sich aus, d und e ebenso.
    // Der einfache Weg (immer größter Schuldner an größten Gläubiger) bräuchte vier Überweisungen.
    const salden = { a: 500, b: -200, c: -300, d: 400, e: -400 };
    const ergebnis = ausgleichBerechnen(new Map(Object.entries(salden)), Object.keys(salden));
    pruefeAusgeglichen(salden, ergebnis);
    assert.equal(ergebnis.length, 3);
  });

  test('gleiche Eingabe, gleiche Vorschläge', () => {
    const salden = new Map(Object.entries({ a: 700, b: -100, c: -250, d: 300, e: -650 }));
    const reihenfolge = ['a', 'b', 'c', 'd', 'e'];
    assert.deepEqual(ausgleichBerechnen(salden, reihenfolge), ausgleichBerechnen(salden, reihenfolge));
  });

  test('zufällige Gruppen werden immer vollständig und mit höchstens n − 1 Überweisungen ausgeglichen', () => {
    const z = zufall(3);
    for (let runde = 0; runde < 200; runde++) {
      const anzahl = 2 + Math.floor(z() * 9);
      const personen = Array.from({ length: anzahl }, (_, i) => `p${i}`);
      /** @type {Record<string, number>} */
      const salden = {};
      let summe = 0;
      for (const p of personen.slice(1)) {
        salden[p] = Math.floor(z() * 20_001) - 10_000;
        summe += salden[p];
      }
      salden.p0 = -summe;
      const ergebnis = ausgleichBerechnen(new Map(Object.entries(salden)), personen);
      pruefeAusgeglichen(salden, ergebnis);
      const ungleichNull = Object.values(salden).filter((w) => w !== 0).length;
      assert.ok(ergebnis.length <= Math.max(0, ungleichNull - 1));
    }
  });

  test('große Gruppe mit 30 Personen wird schnell und vollständig ausgeglichen', () => {
    const z = zufall(11);
    const personen = Array.from({ length: 30 }, (_, i) => `p${i}`);
    /** @type {Record<string, number>} */
    const salden = {};
    let summe = 0;
    for (const p of personen.slice(1)) {
      salden[p] = Math.floor(z() * 200_001) - 100_000;
      summe += salden[p];
    }
    salden.p0 = -summe;
    const start = performance.now();
    const ergebnis = ausgleichBerechnen(new Map(Object.entries(salden)), personen);
    assert.ok(performance.now() - start < 500, 'zu langsam');
    pruefeAusgeglichen(salden, ergebnis);
    assert.ok(ergebnis.length <= 29);
  });

  test('Salden, die nicht null ergeben, sind ein Fehler', () => {
    assert.throws(() => ausgleichBerechnen(new Map([['anna', 100], ['ben', -50]]), ['anna', 'ben']), RechenFehler);
  });
});
