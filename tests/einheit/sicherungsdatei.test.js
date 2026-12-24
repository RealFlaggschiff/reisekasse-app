// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { abgleichLaden } from '../../app/js/abgleich.js';
import { kasseLaden } from '../../app/js/kasse.js';
import { VerschluesselungsFehler } from '../../app/js/verschluesselung.js';
import { falschesGithub, ZUGANG } from './falsches-github.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

const ABGLEICH_PASSPHRASE = 'vier bunte Käfer wandern';
const EIGENE_PASSPHRASE = 'blaue Tasse am Strand';

/** @typedef {ReturnType<typeof falschesGithub>} Github */

/**
 * Ein Gerät, auf Wunsch mit eingerichtetem Abgleich.
 * @param {Github | null} github
 */
async function geraet(github) {
  const db = speicherImArbeitsspeicher();
  const umgebung = testUmgebung();
  const kasse = await kasseLaden(db, umgebung);
  /** @type {Map<string, CryptoKey>} */
  const schluessel = new Map();
  const ablage = { kaputt: false };
  const starten = () =>
    abgleichLaden({
      kasse,
      db,
      abrufen: (github ?? falschesGithub()).abrufen,
      ablageOeffnen: async () => {
        if (ablage.kaputt) throw new Error('Der Speicher für den Schlüssel lässt sich nicht öffnen.');
        return { laden: async (s) => schluessel.get(s), ablegen: async (s, k) => void schluessel.set(s, k) };
      },
      jetzt: umgebung.jetzt,
      zufall: (n) => webcrypto.getRandomValues(new Uint8Array(n)),
      pause: async () => {},
      spaeter: () => () => {},
      beiNeuem: () => {},
    });
  const abgleich = await starten();
  if (github) await abgleich.einrichten({ ...ZUGANG, tokenBis: '', passphrase: ABGLEICH_PASSPHRASE });
  return { db, kasse, abgleich, schluessel, ablage, starten };
}

/** @param {RegExp} meldung */
const fehler = (meldung) => (/** @type {unknown} */ f) => f instanceof VerschluesselungsFehler && meldung.test(f.message);

/** @param {string | null} wert */
function vorhanden(wert) {
  assert.ok(wert !== null);
  return wert;
}

describe('ohne Abgleich', () => {
  test('mit eigener Passphrase; auf einem anderen Gerät öffnet nur sie die Datei', async () => {
    const { abgleich } = await geraet(null);
    assert.equal(abgleich.sicherungOhneEingabe(), false);
    assert.equal(await abgleich.sicherungVerschluesseln('Käse 🍕', null), null, 'ohne Passphrase geht es nicht');
    const datei = vorhanden(await abgleich.sicherungVerschluesseln('Käse 🍕', EIGENE_PASSPHRASE));
    assert.ok(!datei.includes('Käse') && !datei.includes(EIGENE_PASSPHRASE));

    const { abgleich: neu } = await geraet(null);
    assert.equal(await neu.sicherungOeffnen(datei, null), null, 'erst nach der Passphrase fragen');
    await assert.rejects(neu.sicherungOeffnen(datei, 'blaue Tasse am strand'), fehler(/Passphrase ist falsch/));
    assert.equal(await neu.sicherungOeffnen(datei, ` ${EIGENE_PASSPHRASE} `), 'Käse 🍕');
  });

  test('eine zu kurze Passphrase wird abgelehnt', async () => {
    const { abgleich } = await geraet(null);
    await assert.rejects(abgleich.sicherungVerschluesseln('x', 'kurz'), fehler(/mindestens 12 Zeichen/));
  });
});

describe('mit Abgleich', () => {
  test('ohne Eingabe, auch nach einem Neustart; ein neues Gerät braucht die Passphrase des Abgleichs', async () => {
    const { starten } = await geraet(falschesGithub());
    const abgleich = await starten();
    assert.equal(abgleich.sicherungOhneEingabe(), true);
    const datei = vorhanden(await abgleich.sicherungVerschluesseln('Rom', null));
    assert.ok(!datei.includes(ZUGANG.token));
    assert.equal(await abgleich.sicherungOeffnen(datei, null), 'Rom', 'das Gerät kennt den Schlüssel schon');

    const { abgleich: neu } = await geraet(null);
    assert.equal(await neu.sicherungOeffnen(datei, null), null);
    assert.equal(await neu.sicherungOeffnen(datei, ABGLEICH_PASSPHRASE), 'Rom');
  });

  test('auch das zweite Gerät sichert ohne Eingabe', async () => {
    const github = falschesGithub();
    await geraet(github);
    const { abgleich } = await geraet(github);
    const datei = vorhanden(await abgleich.sicherungVerschluesseln('Rom', null));
    const { abgleich: neu } = await geraet(null);
    assert.equal(await neu.sicherungOeffnen(datei, ABGLEICH_PASSPHRASE), 'Rom');
  });

  test('vor dieser Fassung eingerichtet: fragt nach einer Passphrase, nach dem nächsten Abgleich nicht mehr', async () => {
    const { db, starten } = await geraet(falschesGithub());
    const einrichtung = db.daten.einstellungen?.get('abgleich');
    assert.ok(einrichtung && 'metadatei' in einrichtung);
    const { metadatei, ...alt } = einrichtung;
    await db.schreibe('einstellungen', alt);
    const abgleich = await starten();
    assert.equal(abgleich.zustand().eingerichtet, true);
    assert.equal(abgleich.sicherungOhneEingabe(), false);
    assert.equal(await abgleich.sicherungVerschluesseln('Rom', null), null);
    await abgleich.abgleichen();
    assert.equal(abgleich.zustand().fehler, null);
    assert.equal(abgleich.sicherungOhneEingabe(), true);
    assert.equal((await starten()).sicherungOhneEingabe(), true, 'dauerhaft gemerkt');
  });

  test('ist der Schlüssel weg oder die Passphrase woanders geändert, fragt die App nach einer', async () => {
    const github = falschesGithub();
    const { abgleich, schluessel } = await geraet(github);
    schluessel.clear();
    assert.equal(await abgleich.sicherungVerschluesseln('Rom', null), null);

    const b = await geraet(github);
    github.dateien.clear();
    await geraet(github);
    await b.abgleich.abgleichen();
    assert.equal(b.abgleich.zustand().beheben, 'passphrase');
    assert.equal(b.abgleich.sicherungOhneEingabe(), false);
    assert.equal(await b.abgleich.sicherungVerschluesseln('Rom', null), null);

    const ohneNetz = await b.starten();
    assert.equal(ohneNetz.zustand().eingerichtet, true);
    assert.equal(ohneNetz.sicherungOhneEingabe(), false, 'auch nach einem Neustart ohne Netz');
    assert.equal(await ohneNetz.sicherungVerschluesseln('Rom', null), null);
    await ohneNetz.passphraseEingeben(ABGLEICH_PASSPHRASE);
    assert.equal((await b.starten()).sicherungOhneEingabe(), true, 'mit der neuen Passphrase wieder ohne Eingabe');
  });

  test('lässt sich die Schlüsselablage nicht öffnen, geht es mit einer Passphrase', async (t) => {
    const protokoll = t.mock.method(console, 'error', () => {});
    const { abgleich, ablage } = await geraet(falschesGithub());
    ablage.kaputt = true;
    assert.equal(await abgleich.sicherungVerschluesseln('Rom', null), null);
    const datei = vorhanden(await abgleich.sicherungVerschluesseln('Rom', EIGENE_PASSPHRASE));
    assert.equal(await abgleich.sicherungOeffnen(datei, null), null);
    assert.equal(await abgleich.sicherungOeffnen(datei, EIGENE_PASSPHRASE), 'Rom');
    assert.equal(protokoll.mock.callCount(), 2, 'der Fehler steht im Protokoll');
  });
});

test('alte unverschlüsselte Sicherungen und fremde Dateien kommen unverändert zurück', async () => {
  const { abgleich } = await geraet(null);
  for (const text of ['{"format":"reisekasse-sicherung","version":1}', 'Einkaufsliste', '', 'null', '[]', '7', '{"format":7}']) {
    assert.equal(await abgleich.sicherungOeffnen(text, null), text);
  }
});

test('beschädigte und neuere Dateien werden verständlich abgelehnt', async () => {
  const { abgleich } = await geraet(null);
  const datei = JSON.parse(vorhanden(await abgleich.sicherungVerschluesseln('Rom', EIGENE_PASSPHRASE)));
  const gekippt = Buffer.from(datei.inhalt.daten, 'base64');
  gekippt[0] = (gekippt[0] ?? 0) ^ 1;
  const beschaedigt = [
    { ...datei, inhalt: undefined },
    { ...datei, inhalt: { ...datei.inhalt, iv: '' } },
    { ...datei, inhalt: { ...datei.inhalt, daten: gekippt.toString('base64') } },
    { ...datei, inhalt: datei.metadatei.pruefung },
    { ...datei, metadatei: null },
    { ...datei, metadatei: { ...datei.metadatei, runden: 1 } },
  ];
  for (const kaputt of beschaedigt) {
    await assert.rejects(abgleich.sicherungOeffnen(JSON.stringify(kaputt), EIGENE_PASSPHRASE), fehler(/^Die Sicherung ist beschädigt\. Es wurde nichts übernommen\.$/));
  }
  await assert.rejects(abgleich.sicherungOeffnen(JSON.stringify({ ...datei, version: 2 }), null), fehler(/neueren Fassung der App/));
});
