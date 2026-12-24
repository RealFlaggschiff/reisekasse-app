// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kasseLaden } from '../../app/js/kasse.js';
import { tabelleErstellen } from '../../app/js/tabelle.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

/** @param {string} [name] @param {string} [basiswaehrung] */
async function beispiel(name = 'Thailand 2027', basiswaehrung = 'EUR') {
  const umgebung = testUmgebung();
  const kasse = await kasseLaden(speicherImArbeitsspeicher(), umgebung);
  const reise = await kasse.reiseAnlegen({ name, basiswaehrung, personen: [{ name: 'Mia' }, { name: 'Jonas' }, { name: 'Lena' }] });
  const [mia = '', jonas = '', lena = ''] = reise.personenIds;
  /** @param {Partial<import('../../app/js/kasse.js').Entwurf>} werte */
  const buchen = (werte) => {
    umgebung.weiter(1000);
    return kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-19', beschreibung: 'Pizza', betrag: 1000, bezahltVon: mia, fuerPersonen: [mia, jonas, lena], ...werte });
  };
  return { kasse, reise, mia, jonas, lena, buchen, zeilen: () => tabelleErstellen(kasse, reise.id).text.split('\r\n') };
}

test('Tabelle für ein deutsches Excel: älteste zuerst, mit Kurs, Kategorie und Anteil je Person', async () => {
  const { buchen, jonas, lena, zeilen } = await beispiel();
  await buchen({ datum: '2026-12-20', zeit: '14:30', beschreibung: 'Tuk-Tuk', betrag: 290050, waehrung: 'THB', kurs: '36.608', bezahltVon: jonas, fuerPersonen: [jonas, lena] });
  await buchen({ betrag: 123456, beschreibung: 'Hotel Käfer', kategorie: 'unterkunft', kategorieVonHand: true });
  const [kopf, ...rest] = zeilen();
  assert.equal(kopf, '\ufeffDatum;Uhrzeit;Beschreibung;Kategorie;Betrag;Währung;Kurs (1 EUR = …);Betrag in EUR;Bezahlt von;Anteil Mia;Anteil Jonas;Anteil Lena');
  assert.equal(rest.length, 3);
  assert.match(rest[0] ?? '', /^19\.12\.2026;;Hotel Käfer;[^;]+;1234,56;EUR;;1234,56;Mia;411,52;411,52;411,52$/);
  assert.match(rest[1] ?? '', /^20\.12\.2026;14:30;Tuk-Tuk;[^;]+;2900,50;THB;36,608;79,23;Jonas;;39,62;39,61$/);
  assert.equal(rest[2], '', 'die letzte Zeile endet mit einem Umbruch');
});

test('nur Ausgaben; die Restcents von Zahlungen zählen trotzdem wie im Saldo', async () => {
  const { kasse, reise, mia, jonas, lena, buchen, zeilen } = await beispiel();
  await kasse.kontoSetzen(reise.id, { inhaber: [mia, jonas], ein: true });
  await buchen({ art: 'zahlung', betrag: 101, beschreibung: '', bezahltVon: lena, fuerPersonen: [mia, jonas] });
  await buchen({ betrag: 101, bezahltVon: lena, fuerPersonen: [mia, jonas] });
  const geloescht = await buchen({ beschreibung: 'weg' });
  await kasse.buchungLoeschen(geloescht.id);
  const daten = zeilen().slice(1, -1);
  assert.equal(daten.length, 1);
  assert.match(daten[0] ?? '', /;Lena;0,50;0,51;$/);
});

test('vom gemeinsamen Konto bezahlt: mit den Namen der Inhaber', async () => {
  const { kasse, reise, mia, jonas, buchen, zeilen } = await beispiel();
  await kasse.kontoSetzen(reise.id, { inhaber: [mia, jonas], ein: true });
  await buchen({ vonKonto: true });
  assert.match(zeilen()[1] ?? '', /;Gemeinsames Konto \(Mia, Jonas\);/);
});

test('Texte zerreißen die Tabelle nicht und werden in Excel nie zur Formel', async () => {
  const { buchen, zeilen } = await beispiel();
  const faelle = [
    ['Brot; Käse', '"Brot; Käse"'],
    ['Bar „Zum "Anker"“', '"Bar „Zum ""Anker""“"'],
    ['=HYPERLINK("http://x.test")', `"'=HYPERLINK(""http://x.test"")"`],
    ['+49 Karte', "'+49 Karte"],
    ['- Taxi', "'- Taxi"],
    ['@home', "'@home"],
  ];
  for (const [beschreibung] of faelle) await buchen({ beschreibung });
  const daten = zeilen().slice(1, -1);
  faelle.forEach(([, erwartet], i) => assert.ok(daten[i]?.startsWith(`19.12.2026;;${erwartet};`), `${erwartet} in ${daten[i]}`));
});

test('Währungen ohne Nachkommastellen', async () => {
  const { buchen, zeilen } = await beispiel('Japan', 'JPY');
  await buchen({ betrag: 1000 });
  assert.match(zeilen()[1] ?? '', /;1000;JPY;;1000;Mia;33[34];33[34];33[34]$/);
});

test('Der Dateiname nennt die Reise und passt auf jedes Gerät', async () => {
  const faelle = [
    ['Thailand 2027', 'reisekasse-Thailand-2027.csv'],
    ['Süd/Nord: "Käfer"?', 'reisekasse-Süd-Nord-Käfer.csv'],
    ['..', 'reisekasse-reise.csv'],
    ['🏖️ Ko Phi Phi 🏖️', 'reisekasse-Ko-Phi-Phi.csv'],
    ['ภูเก็ต', 'reisekasse-ภูเก็ต.csv'],
  ];
  for (const [name, erwartet] of faelle) {
    const { kasse, reise } = await beispiel(name);
    assert.equal(tabelleErstellen(kasse, reise.id).dateiname, erwartet);
  }
});
