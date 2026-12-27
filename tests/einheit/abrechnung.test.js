// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrechnungsText } from '../../app/js/abrechnung.js';
import { kasseLaden } from '../../app/js/kasse.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

async function beispiel() {
  const kasse = await kasseLaden(speicherImArbeitsspeicher(), testUmgebung());
  const reise = await kasse.reiseAnlegen({ name: 'Thailand 2027', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }, { name: 'Carla' }] });
  const [anna, ben, carla] = reise.personenIds;
  assert.ok(anna && ben && carla);
  return { kasse, reise, anna, ben, carla };
}

/** @param {string} text */
const normal = (text) => text.replace(/[\u00a0\u202f]/g, ' ');

test('Abrechnung als Text: Summe, Salden, Überweisungen, Kategorien und je Person die Rechnung in zeitlicher Reihenfolge', async () => {
  const { kasse, reise, anna, ben, carla } = await beispiel();
  await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', zeit: '14:30', beschreibung: 'Tuk-Tuk', betrag: 790, bezahltVon: ben, fuerPersonen: [ben, carla] });
  await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-19', beschreibung: 'Hotel', betrag: 18600, bezahltVon: anna, fuerPersonen: [anna, ben, carla] });
  await kasse.buchungSpeichern({ reiseId: reise.id, art: 'zahlung', datum: '2026-12-20', beschreibung: '', betrag: 1000, bezahltVon: carla, fuerPersonen: [anna] });

  assert.equal(
    normal(abrechnungsText(kasse, reise.id, 'ausfuehrlich')),
    [
      'Reisekasse: Thailand 2027',
      'Gesamt: 193,90 € (2 Ausgaben)',
      '',
      'Saldo',
      'Anna: +114,00 €',
      'Ben: -58,05 €',
      'Carla: -55,95 €',
      '',
      'So wird ausgeglichen',
      'Ben → Anna: 58,05 €',
      'Carla → Anna: 55,95 €',
      '',
      'Nach Kategorien',
      '🏨 Unterkunft: 186,00 € (96 %)',
      '🚕 Transport: 7,90 € (4 %)',
      '',
      'Anna',
      'Bezahlt: 186,00 €',
      '• 19.12.2026 Hotel: 186,00 €',
      'Verbraucht: 62,00 €',
      '• 19.12.2026 Hotel: 62,00 € (186,00 € für 3)',
      'Zahlungen: -10,00 €',
      '• 20.12.2026 von Carla: -10,00 €',
      'Rechnung: 186,00 € - 62,00 € - 10,00 € = +114,00 €',
      '',
      'Ben',
      'Bezahlt: 7,90 €',
      '• 20.12.2026 14:30 Tuk-Tuk: 7,90 €',
      'Verbraucht: 65,95 €',
      '• 19.12.2026 Hotel: 62,00 € (186,00 € für 3)',
      '• 20.12.2026 14:30 Tuk-Tuk: 3,95 € (7,90 € für 2)',
      'Rechnung: 7,90 € - 65,95 € = -58,05 €',
      '',
      'Carla',
      'Verbraucht: 65,95 €',
      '• 19.12.2026 Hotel: 62,00 € (186,00 € für 3)',
      '• 20.12.2026 14:30 Tuk-Tuk: 3,95 € (7,90 € für 2)',
      'Zahlungen: +10,00 €',
      '• 20.12.2026 an Anna: +10,00 €',
      'Rechnung: 0,00 € - 65,95 € + 10,00 € = -55,95 €',
    ].join('\n'),
  );
});

test('ohne Buchungen: alle sind quitt, keine leeren Abschnitte', async () => {
  const { kasse, reise } = await beispiel();
  assert.equal(
    normal(abrechnungsText(kasse, reise.id, 'ausfuehrlich')),
    ['Reisekasse: Thailand 2027', 'Gesamt: 0,00 € (0 Ausgaben)', '', 'Saldo', 'Anna: 0,00 €', 'Ben: 0,00 €', 'Carla: 0,00 €', '', 'Alle sind quitt.'].join('\n'),
  );
});

test('fehlt bei Ausgaben der Betrag, steht das in der Abrechnung, kurz und ausführlich', async () => {
  const { kasse, reise, anna } = await beispiel();
  const platzhalter = { reiseId: reise.id, art: /** @type {const} */ ('ausgabe'), datum: '2026-12-20', beschreibung: 'Tauchkurs', betrag: 0, bezahltVon: anna, fuerPersonen: [anna] };
  await kasse.buchungSpeichern(platzhalter);
  for (const umfang of /** @type {const} */ (['kurz', 'ausfuehrlich'])) {
    assert.match(normal(abrechnungsText(kasse, reise.id, umfang)), /\nGesamt: 0,00 € \(1 Ausgabe\)\nBei 1 Ausgabe fehlt noch der Betrag\.\n\nSaldo\n/);
  }
  await kasse.buchungSpeichern(platzhalter);
  assert.match(abrechnungsText(kasse, reise.id, 'kurz'), /\nBei 2 Ausgaben fehlt noch der Betrag\.\n/);
});

test('eine Ausgabe ohne Beschreibung und Sonderzeichen bleiben lesbar', async () => {
  const { kasse, reise, anna } = await beispiel();
  await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', beschreibung: '', betrag: 300, bezahltVon: anna, fuerPersonen: [anna] });
  await kasse.personUmbenennen(anna, 'Zoë *fett*');
  const text = normal(abrechnungsText(kasse, reise.id, 'ausfuehrlich'));
  assert.match(text, /Gesamt: 3,00 € \(1 Ausgabe\)/);
  assert.match(text, /\nZoë \*fett\*\nBezahlt: 3,00 €\n• 20\.12\.2026 Ohne Beschreibung: 3,00 €\nVerbraucht: 3,00 €\n• 20\.12\.2026 Ohne Beschreibung: 3,00 € \(allein\)\n/);
});

test('kurze Abrechnung: nur Summe, Salden und Überweisungen, keine einzelnen Buchungen', async () => {
  const { kasse, reise, anna, ben, carla } = await beispiel();
  await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-19', beschreibung: 'Hotel', betrag: 18600, bezahltVon: anna, fuerPersonen: [anna, ben, carla] });
  await kasse.buchungSpeichern({ reiseId: reise.id, art: 'zahlung', datum: '2026-12-20', beschreibung: '', betrag: 6200, bezahltVon: ben, fuerPersonen: [anna] });

  assert.equal(
    normal(abrechnungsText(kasse, reise.id, 'kurz')),
    [
      'Reisekasse: Thailand 2027',
      'Gesamt: 186,00 € (1 Ausgabe)',
      '',
      'Saldo',
      'Anna: +62,00 €',
      'Ben: 0,00 €',
      'Carla: -62,00 €',
      '',
      'So wird ausgeglichen',
      'Carla → Anna: 62,00 €',
    ].join('\n'),
  );
});

test('ausführliche Abrechnung nennt bei Fremdwährung auch den Originalbetrag, bei Zahlungen auch die Notiz', async () => {
  const { kasse, reise, anna, ben, carla } = await beispiel();
  await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-19', beschreibung: 'Tuk-Tuk', betrag: 120000, waehrung: 'THB', kurs: '36.608', bezahltVon: anna, fuerPersonen: [anna, ben, carla] });
  await kasse.buchungSpeichern({ reiseId: reise.id, art: 'zahlung', datum: '2026-12-20', beschreibung: 'bar', betrag: 40000, waehrung: 'THB', kurs: '40', bezahltVon: ben, fuerPersonen: [anna] });
  const text = normal(abrechnungsText(kasse, reise.id, 'ausfuehrlich'));
  assert.match(text, /\n• 19\.12\.2026 Tuk-Tuk: 32,78 € \(1\.200,00 ฿\)\n/);
  assert.match(text, /\n• 19\.12\.2026 Tuk-Tuk: 10,93 € \(32,78 € für 3\)\n/);
  assert.match(text, /\n• 20\.12\.2026 von Ben: -10,00 € \(400,00 ฿, bar\)\n/);
  assert.match(text, /\n• 20\.12\.2026 an Anna: \+10,00 € \(400,00 ฿, bar\)\n/);
});

test('„Nach Kategorien“ nur in der ausführlichen Abrechnung; ältere Ausgaben ohne Kategorie zählen als Sonstiges', async () => {
  const db = speicherImArbeitsspeicher();
  const umgebung = testUmgebung();
  const erste = await kasseLaden(db, umgebung);
  const reise = await erste.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }] });
  const [anna, ben] = reise.personenIds;
  assert.ok(anna && ben);
  const alt = await erste.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-19', beschreibung: 'Pizza', betrag: 3000, bezahltVon: anna, fuerPersonen: [anna, ben] });
  // Wie eine Ausgabe von vor Stufe 5: ohne Kategorie im Speicher.
  const { kategorie, kategorieVonHand, ...ohneKategorie } = alt;
  await db.schreibe('buchungen', ohneKategorie);
  const kasse = await kasseLaden(db, umgebung);
  await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', beschreibung: 'Pizza', betrag: 1000, bezahltVon: anna, fuerPersonen: [anna, ben] });
  await kasse.buchungSpeichern({ reiseId: reise.id, art: 'zahlung', datum: '2026-12-20', beschreibung: '', betrag: 500, bezahltVon: ben, fuerPersonen: [anna] });

  assert.doesNotMatch(abrechnungsText(kasse, reise.id, 'kurz'), /Nach Kategorien/);
  const text = normal(abrechnungsText(kasse, reise.id, 'ausfuehrlich'));
  assert.match(text, /\n\nNach Kategorien\n📦 Sonstiges: 30,00 € \(75 %\)\n🍽️ Restaurant: 10,00 € \(25 %\)\n\n/);
});
