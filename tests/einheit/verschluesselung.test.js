// @ts-check
import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, pbkdf2Sync } from 'node:crypto';
import { entschluesseln, metadateiAnlegen, metadateiLesen, schluesselAbleiten, verschluesseln, VerschluesselungsFehler } from '../../app/js/verschluesselung.js';

const PASSPHRASE = 'vier bunte Käfer wandern';

/** Vorhersagbarer „Zufall“: jeder Aufruf liefert andere Bytes, jeder Testlauf dieselben. */
function testZufall() {
  let aufruf = 0;
  return (/** @type {number} */ anzahl) => {
    aufruf++;
    return Uint8Array.from({ length: anzahl }, (_, i) => (aufruf * 31 + i * 7) % 256);
  };
}

/** @param {RegExp} meldung */
const fehler = (meldung) => (/** @type {unknown} */ f) => f instanceof VerschluesselungsFehler && meldung.test(f.message);

/** @type {Awaited<ReturnType<typeof metadateiAnlegen>>} */
let angelegt;
const zufall = testZufall();
before(async () => {
  angelegt = await metadateiAnlegen(PASSPHRASE, zufall);
});

/**
 * Ändert ein Feld einer JSON-Datei.
 * @param {string} text
 * @param {Record<string, unknown>} felder
 */
const mit = (text, felder) => JSON.stringify({ ...JSON.parse(text), ...felder });

/** Kippt ein Bit in einem Base64-Feld. @param {string} base64 @param {number} stelle */
function gekippt(base64, stelle) {
  const bytes = Buffer.from(base64, 'base64');
  const i = stelle < 0 ? bytes.length + stelle : stelle;
  bytes[i] = (bytes[i] ?? 0) ^ 1;
  return bytes.toString('base64');
}

describe('Verschlüsseln und entschlüsseln', () => {
  const texte = [
    ['leer', ''],
    ['unsichtbares Zeichen am Anfang', '\ufeffText'],
    ['Umlaute und Emoji', 'Käsefondue für „Jürgen“ 🍕'],
    ['JSON', JSON.stringify({ betrag: 1250, zeilen: ['a\nb', '\u0000'] })],
    ['3 Millionen Zeichen', 'äb7'.repeat(1_000_000)],
  ];
  for (const [name, text = ''] of texte) {
    test(`hin und zurück: ${name}`, async () => {
      const datei = await verschluesseln(text, 'stand', angelegt.schluessel, zufall);
      assert.ok((await entschluesseln(datei, 'stand', angelegt.schluessel)) === text);
    });
  }

  test('jeder Vorgang nimmt eine neue IV, derselbe Text sieht jedes Mal anders aus', async () => {
    const dateien = [];
    for (let i = 0; i < 3; i++) dateien.push(JSON.parse(await verschluesseln('gleich', 'stand', angelegt.schluessel, zufall)));
    assert.equal(new Set(dateien.map((d) => d.iv)).size, 3);
    assert.equal(new Set(dateien.map((d) => d.daten)).size, 3);
    assert.equal(Buffer.from(dateien[0].iv, 'base64').length, 12);
  });

  test('weder Klartext noch Passphrase stehen in den Dateien', async () => {
    const datei = await verschluesseln('Geheimnis', 'stand', angelegt.schluessel, zufall);
    for (const text of [datei, JSON.stringify(angelegt.metadatei)]) {
      for (const geheim of ['Geheimnis', PASSPHRASE, Buffer.from('Geheimnis').toString('base64'), Buffer.from(PASSPHRASE).toString('base64')]) {
        assert.ok(!text.includes(geheim));
      }
    }
  });

  test('das Format ist Standard: Node entschlüsselt es unabhängig mit PBKDF2-SHA-256 und AES-256-GCM', async () => {
    const { metadatei, schluessel } = angelegt;
    const datei = JSON.parse(await verschluesseln('Prüfung von außen', 'stand', schluessel, zufall));
    assert.deepEqual([datei.format, datei.version], ['reisekasse-verschluesselt', 1]);
    assert.ok(metadatei.runden >= 600_000);
    const roh = pbkdf2Sync(PASSPHRASE, Buffer.from(metadatei.salt, 'base64'), metadatei.runden, 32, 'sha256');
    const daten = Buffer.from(datei.daten, 'base64');
    const d = createDecipheriv('aes-256-gcm', roh, Buffer.from(datei.iv, 'base64'));
    d.setAAD(Buffer.from('reisekasse-verschluesselt|1|stand'));
    d.setAuthTag(daten.subarray(-16));
    assert.equal(Buffer.concat([d.update(daten.subarray(0, -16)), d.final()]).toString(), 'Prüfung von außen');
  });

  test('der Schlüssel lässt sich nicht auslesen', async () => {
    const { schluessel } = angelegt;
    assert.equal(schluessel.extractable, false);
    assert.deepEqual([...schluessel.usages].sort(), ['decrypt', 'encrypt']);
    await assert.rejects(crypto.subtle.exportKey('raw', schluessel));
  });

  /** @type {[string, (datei: string) => string, RegExp][]} */
  const beschaedigt = [
    ['ein Bit in den Daten', (d) => mit(d, { daten: gekippt(JSON.parse(d).daten, 0) }), /beschädigt/],
    ['ein Bit im Prüfcode', (d) => mit(d, { daten: gekippt(JSON.parse(d).daten, -1) }), /beschädigt/],
    ['ein Bit in der IV', (d) => mit(d, { iv: gekippt(JSON.parse(d).iv, 3) }), /beschädigt/],
    ['Daten gekürzt', (d) => mit(d, { daten: JSON.parse(d).daten.slice(0, -8) }), /beschädigt/],
    ['Daten kürzer als der Prüfcode', (d) => mit(d, { daten: 'AAAA' }), /beschädigt/],
    ['IV zu kurz', (d) => mit(d, { iv: 'AAAA' }), /beschädigt/],
    ['kein Base64', (d) => mit(d, { daten: '%%%' }), /beschädigt/],
    ['Feld fehlt', (d) => mit(d, { iv: undefined }), /beschädigt/],
    ['halbe Datei', (d) => d.slice(0, d.length / 2), /keine verschlüsselte Datei/],
    ['leer', () => '', /keine verschlüsselte Datei/],
    ['null', () => 'null', /keine verschlüsselte Datei/],
    ['fremdes JSON', () => '{"format":"etwas"}', /keine verschlüsselte Datei/],
    ['neuere Fassung', (d) => mit(d, { version: 2 }), /neueren Fassung/],
    ['krumme Fassung', (d) => mit(d, { version: 0 }), /keine verschlüsselte Datei/],
  ];
  for (const [name, aendern, meldung] of beschaedigt) {
    test(`abgelehnt: ${name}`, async () => {
      const datei = await verschluesseln('{"a":1}', 'stand', angelegt.schluessel, zufall);
      await assert.rejects(entschluesseln(aendern(datei), 'stand', angelegt.schluessel), fehler(meldung));
    });
  }

  test('eine Datei lässt sich nicht für einen anderen Zweck unterschieben', async () => {
    const datei = await verschluesseln('x', 'stand', angelegt.schluessel, zufall);
    await assert.rejects(entschluesseln(datei, 'pruefung', angelegt.schluessel), fehler(/beschädigt/));
  });
});

describe('Passphrase und Metadatei', () => {
  test('zweites Gerät: gleiche Passphrase und Metadatei ergeben denselben Schlüssel', async () => {
    const metadatei = metadateiLesen(JSON.stringify(angelegt.metadatei));
    assert.deepEqual(metadatei, angelegt.metadatei);
    const schluessel = await schluesselAbleiten(PASSPHRASE, metadatei);
    const datei = await verschluesseln('vom ersten Gerät', 'stand', angelegt.schluessel, zufall);
    assert.equal(await entschluesseln(datei, 'stand', schluessel), 'vom ersten Gerät');
  });

  test('andere Schreibweise desselben Umlauts und Leerzeichen am Rand zählen nicht', async () => {
    await schluesselAbleiten(`  ${PASSPHRASE.normalize('NFD')} `, angelegt.metadatei);
  });

  test('falsche Passphrase fällt sofort auf, auch bei nur einem Buchstaben Unterschied', async () => {
    for (const falsch of ['vier bunte Käfer Wandern', 'vier bunte Käfer', '']) {
      await assert.rejects(schluesselAbleiten(falsch, angelegt.metadatei), fehler(/Passphrase ist falsch/), falsch);
    }
  });

  test('zu kurze neue Passphrase wird abgelehnt, Leerzeichen am Rand helfen nicht', async () => {
    for (const kurz of ['', 'elf Zeichen', 'elf Zeichen     ']) {
      await assert.rejects(metadateiAnlegen(kurz, zufall), fehler(/mindestens 12 Zeichen/), kurz);
    }
  });

  test('jede neue Metadatei hat ein eigenes Salt', async () => {
    const zweite = await metadateiAnlegen(PASSPHRASE, zufall);
    assert.notEqual(zweite.metadatei.salt, angelegt.metadatei.salt);
    const datei = await verschluesseln('x', 'stand', zweite.schluessel, zufall);
    await assert.rejects(entschluesseln(datei, 'stand', angelegt.schluessel), fehler(/beschädigt oder mit einer anderen Passphrase/));
  });

  test('vertauschtes Salt oder beschädigter Prüfwert: kein Schlüssel', async () => {
    const { metadatei } = angelegt;
    await assert.rejects(schluesselAbleiten(PASSPHRASE, { ...metadatei, salt: gekippt(metadatei.salt, 0) }), fehler(/Passphrase ist falsch/));
    const pruefung = { ...metadatei.pruefung, daten: gekippt(metadatei.pruefung.daten, 0) };
    await assert.rejects(schluesselAbleiten(PASSPHRASE, { ...metadatei, pruefung }), fehler(/Passphrase ist falsch/));
  });

  /** @type {[string, Record<string, unknown>, RegExp][]} */
  const ungueltig = [
    ['zu wenige Runden, das würde den Schutz schwächen', { runden: 599_999 }, /beschädigt/],
    ['so viele Runden, dass das Handy hängen bliebe', { runden: 1e9 }, /beschädigt/],
    ['Runden als Text', { runden: '600000' }, /beschädigt/],
    ['Salt zu kurz', { salt: 'AAAA' }, /beschädigt/],
    ['Salt kein Base64', { salt: '%%%' }, /beschädigt/],
    ['Prüfwert fehlt', { pruefung: undefined }, /beschädigt/],
    ['Prüfwert kein Objekt', { pruefung: 'x' }, /beschädigt/],
    ['neuere Fassung', { version: 2 }, /neueren Fassung/],
    ['anderes Format', { format: 'reisekasse-sicherung' }, /keine Metadatei/],
  ];
  for (const [name, felder, meldung] of ungueltig) {
    test(`Metadatei abgelehnt: ${name}`, () => {
      assert.throws(() => metadateiLesen(mit(JSON.stringify(angelegt.metadatei), felder)), fehler(meldung));
    });
  }
  test('Metadatei abgelehnt: kein JSON', () => assert.throws(() => metadateiLesen('<html>'), fehler(/keine Metadatei/)));
});
