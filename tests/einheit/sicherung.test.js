// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  neuerAls,
  SicherungsFehler,
  sicherungDateiname,
  sicherungErstellen,
  sicherungLesen,
} from '../../app/js/sicherung.js';

const KOPF = { createdAt: '2026-12-20T10:00:00.000Z', updatedAt: '2026-12-20T10:00:00.000Z', deviceId: 'geraet-a', deleted: false };
const anna = { id: 'p1', name: 'Anna', ...KOPF };
const ben = { id: 'p2', name: 'Ben', ...KOPF, deleted: true };
const reise = { id: 'r1', name: 'Alpen', basiswaehrung: 'EUR', personenIds: ['p1', 'p2'], ...KOPF };
const buchung = {
  id: 'b1', reiseId: 'r1', art: 'ausgabe', datum: '2026-12-19', zeit: '12:30', beschreibung: 'Hütte', betrag: 5000, waehrung: 'EUR',
  kurs: '1', betragBasis: 5000, bezahltVon: 'p1', fuerPersonen: ['p1', 'p2'], kategorie: 'unterkunft', kategorieVonHand: false, ...KOPF,
};
const daten = { personen: [anna, ben], reisen: [reise], buchungen: [buchung] };
const JETZT = new Date('2026-12-21T14:05:00.000Z');

/** @param {RegExp} meldung */
const sicherungsFehler = (meldung) => (/** @type {unknown} */ f) => f instanceof SicherungsFehler && meldung.test(f.message);

describe('Sicherung erstellen', () => {
  test('enthält Kennung, Fassung, Zeitpunkt und alle Einträge, auch gelöschte', () => {
    const s = sicherungErstellen(daten, JETZT);
    assert.equal(s.format, 'reisekasse-sicherung');
    assert.equal(s.version, 1);
    assert.equal(s.erstellt, '2026-12-21T14:05:00.000Z');
    assert.deepEqual(s.personen, [anna, ben]);
    assert.deepEqual(s.reisen, [reise]);
    assert.deepEqual(s.buchungen, [buchung]);
  });

  test('übernimmt nur Personen, Reisen und Buchungen, sonst nichts', () => {
    const s = sicherungErstellen({ ...daten, einstellungen: { geraetId: 'geheim' } }, JETZT);
    assert.deepEqual(Object.keys(s).sort(), ['buchungen', 'erstellt', 'format', 'personen', 'reisen', 'version']);
  });

  test('der Dateiname trägt den Tag in Ortszeit', () => {
    assert.equal(sicherungDateiname(new Date(2026, 11, 21, 23, 59)), 'reisekasse-sicherung-2026-12-21.json');
    assert.equal(sicherungDateiname(new Date(2027, 0, 1, 0, 1)), 'reisekasse-sicherung-2027-01-01.json');
  });
});

describe('Sicherung lesen', () => {
  const text = JSON.stringify(sicherungErstellen(daten, JETZT));

  test('hin und zurück ergibt dieselben Einträge', () => {
    const s = sicherungLesen(text);
    assert.deepEqual(s, sicherungErstellen(daten, JETZT));
  });

  test('Einträge mit Feldern aus späteren Fassungen bleiben erhalten', () => {
    const mehr = JSON.parse(text);
    mehr.buchungen[0].neuesFeld = 'x';
    assert.equal(/** @type {any} */ (sicherungLesen(JSON.stringify(mehr)).buchungen[0]).neuesFeld, 'x');
  });

  test('eine Sicherung ohne Einträge ist gültig', () => {
    const leer = sicherungErstellen({ personen: [], reisen: [], buchungen: [] }, JETZT);
    assert.deepEqual(sicherungLesen(JSON.stringify(leer)).reisen, []);
  });

  test('keine Sicherung: leer, kein JSON, falsche Kennung, Liste, Zahl', () => {
    for (const kaputt of ['', '   ', 'Hallo', '{"format":', '[]', '42', 'null', JSON.stringify({ ...JSON.parse(text), format: 'anderes' }),
      JSON.stringify({ ...JSON.parse(text), format: undefined })]) {
      assert.throws(() => sicherungLesen(kaputt), sicherungsFehler(/keine Sicherung der Reisekasse/), kaputt);
    }
  });

  test('eine Sicherung aus einer neueren Fassung der App wird abgelehnt', () => {
    const neuer = JSON.stringify({ ...JSON.parse(text), version: 2 });
    assert.throws(() => sicherungLesen(neuer), sicherungsFehler(/neueren Fassung der App/));
  });

  test('eine ungültige Fassung oder ein ungültiger Zeitpunkt gilt als keine Sicherung', () => {
    for (const aenderung of [{ version: 0 }, { version: '1' }, { version: 1.5 }, { erstellt: 'gestern' }, { erstellt: undefined }]) {
      assert.throws(() => sicherungLesen(JSON.stringify({ ...JSON.parse(text), ...aenderung })), sicherungsFehler(/keine Sicherung/));
    }
  });

  test('fehlende Listen gelten als beschädigt', () => {
    for (const liste of ['personen', 'reisen', 'buchungen']) {
      const ohne = JSON.parse(text);
      ohne[liste] = { a: 1 };
      assert.throws(() => sicherungLesen(JSON.stringify(ohne)), sicherungsFehler(/beschädigt/), liste);
    }
  });

  test('ungültige Einträge: die ganze Sicherung wird abgelehnt, mit Anzahl', () => {
    const kaputt = JSON.parse(text);
    kaputt.buchungen[0].betrag = 'viel';
    kaputt.personen[1].id = '';
    assert.throws(() => sicherungLesen(JSON.stringify(kaputt)), sicherungsFehler(/beschädigt: 2 Einträge sind ungültig/));
  });

  test('ein einzelner ungültiger Eintrag steht in der Einzahl', () => {
    const kaputt = JSON.parse(text);
    kaputt.reisen[0].basiswaehrung = 'euro';
    assert.throws(() => sicherungLesen(JSON.stringify(kaputt)), sicherungsFehler(/1 Eintrag ist ungültig/));
  });

  test('zu große Dateien werden abgelehnt, ohne sie zu lesen', () => {
    assert.throws(() => sicherungLesen('x'.repeat(50_000_001)), sicherungsFehler(/zu groß/));
  });
});

describe('neuer als', () => {
  test('das spätere updatedAt gewinnt', () => {
    const alt = { updatedAt: '2026-12-20T10:00:00.000Z', deviceId: 'b' };
    const neu = { updatedAt: '2026-12-20T10:00:01.000Z', deviceId: 'a' };
    assert.equal(neuerAls(neu, alt), true);
    assert.equal(neuerAls(alt, neu), false);
  });

  test('bei gleicher Zeit entscheidet die Gerätekennung, gleiche Fassung ist nicht neuer', () => {
    const a = { updatedAt: '2026-12-20T10:00:00.000Z', deviceId: 'a' };
    const b = { updatedAt: '2026-12-20T10:00:00.000Z', deviceId: 'b' };
    assert.equal(neuerAls(b, a), true);
    assert.equal(neuerAls(a, b), false);
    assert.equal(neuerAls(a, { ...a }), false);
  });

  test('Zeiten mit und ohne Millisekunden werden als Zeitpunkt verglichen', () => {
    assert.equal(neuerAls({ updatedAt: '2026-12-20T10:00:00.5Z', deviceId: 'a' }, { updatedAt: '2026-12-20T10:00:00Z', deviceId: 'a' }), true);
  });
});
