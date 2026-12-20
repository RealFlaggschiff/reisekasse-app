// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { KursFehler, kursdienstLaden } from '../../app/js/kurse.js';
import { speicherImArbeitsspeicher } from './hilfen.js';

const HEUTE = () => new Date(2026, 11, 20, 11, 0);

/**
 * Ersetzt das Internet: beantwortet Anfragen aus einer Liste von Regeln und merkt sich jede URL.
 * @param {(url: string) => { status: number, json?: unknown, jsonFehler?: boolean } | Error} antwort
 */
function falschesNetz(antwort) {
  /** @type {string[]} */
  const urls = [];
  /** @type {AbortSignal[]} */
  const signale = [];
  /** @type {import('../../app/js/kurse.js').Abrufen} */
  const abrufen = async (url, { signal }) => {
    urls.push(url);
    signale.push(signal);
    const a = antwort(url);
    if (a instanceof Error) throw a;
    return {
      ok: a.status >= 200 && a.status < 300,
      status: a.status,
      json: async () => {
        if (a.jsonFehler) throw new SyntaxError('Unexpected token < in JSON');
        return a.json;
      },
    };
  };
  return { abrufen, urls, signale };
}

/** @param {string} datum @param {number} rate @param {string} [quote] */
const kursAntwort = (datum, rate, quote = 'THB') => ({ status: 200, json: { date: datum, base: 'EUR', quote, rate } });
const EZB_KENNT_NICHT = { status: 422, json: { status: 422, message: "ECB doesn't quote VND; try base=EUR" } };

/** @param {RegExp} meldung */
const kursFehler = (meldung) => (/** @type {unknown} */ f) => f instanceof KursFehler && meldung.test(f.message);

describe('Kurs abrufen', () => {
  test('fragt zuerst die EZB, nur mit Währungscodes und Datum', async () => {
    const netz = falschesNetz(() => kursAntwort('2026-12-18', 36.608));
    const dienst = await kursdienstLaden(speicherImArbeitsspeicher(), HEUTE, netz.abrufen);
    assert.deepEqual(await dienst.kurs('EUR', 'THB', '2026-12-19'), { kurs: '36.608', quelle: 'EZB', kursDatum: '2026-12-18', alt: false });
    assert.deepEqual(netz.urls, ['https://api.frankfurter.dev/v2/rate/EUR/THB?date=2026-12-19&providers=ecb']);
    assert.ok(netz.signale[0] instanceof AbortSignal, 'mit Zeitlimit');
  });

  test('kennt die EZB die Währung nicht, kommt der Kurs aus anderen Zentralbanken', async () => {
    const netz = falschesNetz((url) => (url.includes('providers=ecb') ? EZB_KENNT_NICHT : kursAntwort('2026-12-18', 27012.5, 'VND')));
    const dienst = await kursdienstLaden(speicherImArbeitsspeicher(), HEUTE, netz.abrufen);
    assert.deepEqual(await dienst.kurs('EUR', 'VND', '2026-12-18'), { kurs: '27012.5', quelle: 'Frankfurter', kursDatum: '2026-12-18', alt: false });
    assert.equal(netz.urls[1], 'https://api.frankfurter.dev/v2/rate/EUR/VND?date=2026-12-18');
  });

  test('gleiche Währung braucht kein Netz', async () => {
    const netz = falschesNetz(() => new Error('darf nicht passieren'));
    const dienst = await kursdienstLaden(speicherImArbeitsspeicher(), HEUTE, netz.abrufen);
    assert.equal((await dienst.kurs('EUR', 'EUR', '2026-12-19')).kurs, '1');
    assert.deepEqual(netz.urls, []);
  });

  test('ein Datum in der Zukunft fragt nach dem Kurs von heute', async () => {
    const netz = falschesNetz(() => kursAntwort('2026-12-18', 36.608));
    const dienst = await kursdienstLaden(speicherImArbeitsspeicher(), HEUTE, netz.abrufen);
    await dienst.kurs('EUR', 'THB', '2027-01-05');
    assert.match(netz.urls[0] ?? '', /date=2026-12-20&/);
  });

  for (const code of ['thb', 'TH', 'THB/../x', '']) {
    test(`ungültiger Code „${code}“ geht nie ins Netz`, async () => {
      const netz = falschesNetz(() => kursAntwort('2026-12-18', 36.608));
      const dienst = await kursdienstLaden(speicherImArbeitsspeicher(), HEUTE, netz.abrufen);
      await assert.rejects(dienst.kurs('EUR', code, '2026-12-19'), kursFehler(/unbekannt/));
      assert.deepEqual(netz.urls, []);
    });
  }
});

describe('Kurse zwischenspeichern', () => {
  test('ein vergangener Tag wird nur einmal abgerufen, auch nach Neustart', async () => {
    const db = speicherImArbeitsspeicher();
    const netz = falschesNetz(() => kursAntwort('2026-12-18', 36.608));
    await (await kursdienstLaden(db, HEUTE, netz.abrufen)).kurs('EUR', 'THB', '2026-12-19');
    const neu = await kursdienstLaden(db, HEUTE, netz.abrufen);
    assert.deepEqual(await neu.kurs('EUR', 'THB', '2026-12-19'), { kurs: '36.608', quelle: 'EZB', kursDatum: '2026-12-18', alt: false });
    assert.equal(netz.urls.length, 1);
  });

  test('heute ohne Kurs von heute wird später noch einmal gefragt', async () => {
    const netz = falschesNetz(() => kursAntwort('2026-12-18', 36.608));
    const dienst = await kursdienstLaden(speicherImArbeitsspeicher(), HEUTE, netz.abrufen);
    await dienst.kurs('EUR', 'THB', '2026-12-20');
    await dienst.kurs('EUR', 'THB', '2026-12-20');
    assert.equal(netz.urls.length, 2);
  });

  test('ein kaputter Zwischenspeicher wird ignoriert', async () => {
    const db = speicherImArbeitsspeicher();
    await db.schreibe('einstellungen', { schluessel: 'kurse', eintraege: { 'EUR-THB-2026-12-19': { kurs: 'kaputt' }, x: null } });
    const netz = falschesNetz(() => kursAntwort('2026-12-18', 36.608));
    const dienst = await kursdienstLaden(db, HEUTE, netz.abrufen);
    assert.equal((await dienst.kurs('EUR', 'THB', '2026-12-19')).kurs, '36.608');
    assert.equal(netz.urls.length, 1);
  });
});

describe('Fehler beim Abruf', () => {
  const faelle = [
    ['kein Netz', () => new TypeError('Failed to fetch'), /keine Verbindung/i],
    ['Zeitüberschreitung', () => new DOMException('signal timed out', 'TimeoutError'), /antwortet nicht/],
    ['Störung beim Dienst', () => ({ status: 503 }), /Störung/],
    ['unbekannte Währung', () => ({ status: 422, json: { status: 422, message: 'invalid currency: XAF' } }), /keinen Kurs für XAF/],
    ['kein Kurs für den Tag', () => ({ status: 404, json: { status: 404, message: 'not found' } }), /keinen Kurs für XAF/],
    ['kaputte Antwort', () => ({ status: 200, jsonFehler: true }), /unbrauchbar/],
    ['Kurs als Text', () => ({ status: 200, json: { date: '2026-12-18', base: 'EUR', quote: 'XAF', rate: '655.957' } }), /unbrauchbar/],
    ['Kurs 0', () => ({ status: 200, json: { date: '2026-12-18', base: 'EUR', quote: 'XAF', rate: 0 } }), /unbrauchbar/],
    ['falsche Währung', () => ({ status: 200, json: { date: '2026-12-18', base: 'EUR', quote: 'USD', rate: 1.05 } }), /unbrauchbar/],
    ['falsches Datum', () => ({ status: 200, json: { date: '18.12.2026', base: 'EUR', quote: 'XAF', rate: 655.957 } }), /unbrauchbar/],
    ['leere Antwort', () => ({ status: 200, json: null }), /unbrauchbar/],
  ];
  for (const [name, antwort, meldung] of faelle) {
    test(`${name}: verständliche Meldung`, async () => {
      const netz = falschesNetz(/** @type {() => any} */ (antwort));
      const dienst = await kursdienstLaden(speicherImArbeitsspeicher(), HEUTE, netz.abrufen);
      await assert.rejects(dienst.kurs('EUR', 'XAF', '2026-12-19'), kursFehler(/** @type {RegExp} */ (meldung)));
    });
  }

  test('ohne Netz wird der letzte bekannte Kurs vorgeschlagen', async () => {
    const db = speicherImArbeitsspeicher();
    let online = true;
    const netz = falschesNetz((url) =>
      !online ? new TypeError('Failed to fetch') : url.includes('2026-12-10') ? kursAntwort('2026-12-10', 36.1) : kursAntwort('2026-12-15', 36.5),
    );
    const dienst = await kursdienstLaden(db, HEUTE, netz.abrufen);
    await dienst.kurs('EUR', 'THB', '2026-12-15');
    await dienst.kurs('EUR', 'THB', '2026-12-10');
    online = false;
    assert.deepEqual(await dienst.kurs('EUR', 'THB', '2026-12-19'), { kurs: '36.5', quelle: 'EZB', kursDatum: '2026-12-15', alt: true });
    await assert.rejects(dienst.kurs('EUR', 'USD', '2026-12-19'), kursFehler(/keine Verbindung/i), 'andere Währung hat keinen Ersatz');
  });
});
