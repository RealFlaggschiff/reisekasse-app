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

test('Abrechnung als Text: Summe, Salden, Überweisungen und alle Buchungen in zeitlicher Reihenfolge', async () => {
  const { kasse, reise, anna, ben, carla } = await beispiel();
  await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', beschreibung: 'Tuk-Tuk', betrag: 790, bezahltVon: ben, fuerPersonen: [ben, carla] });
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
      'Ausgaben',
      '19.12.2026 Hotel: 186,00 € (Anna für alle)',
      '20.12.2026 Tuk-Tuk: 7,90 € (Ben für Ben, Carla)',
      '',
      'Zahlungen',
      '20.12.2026 Carla → Anna: 10,00 €',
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

test('eine Ausgabe ohne Beschreibung und Sonderzeichen bleiben lesbar', async () => {
  const { kasse, reise, anna } = await beispiel();
  await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-20', beschreibung: '', betrag: 300, bezahltVon: anna, fuerPersonen: [anna] });
  await kasse.personUmbenennen(anna, 'Zoë *fett*');
  const text = normal(abrechnungsText(kasse, reise.id, 'ausfuehrlich'));
  assert.match(text, /Gesamt: 3,00 € \(1 Ausgabe\)/);
  assert.match(text, /20\.12\.2026 Ohne Beschreibung: 3,00 € \(Zoë \*fett\* für Zoë \*fett\*\)/);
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

test('ausführliche Abrechnung nennt bei Fremdwährung auch den Originalbetrag', async () => {
  const { kasse, reise, anna, ben, carla } = await beispiel();
  await kasse.buchungSpeichern({ reiseId: reise.id, art: 'ausgabe', datum: '2026-12-19', beschreibung: 'Tuk-Tuk', betrag: 120000, waehrung: 'THB', kurs: '36.608', bezahltVon: anna, fuerPersonen: [anna, ben, carla] });
  await kasse.buchungSpeichern({ reiseId: reise.id, art: 'zahlung', datum: '2026-12-20', beschreibung: '', betrag: 40000, waehrung: 'THB', kurs: '40', bezahltVon: ben, fuerPersonen: [anna] });
  const text = normal(abrechnungsText(kasse, reise.id, 'ausfuehrlich'));
  assert.match(text, /\n19\.12\.2026 Tuk-Tuk: 32,78 € \(1\.200,00 ฿, Anna für alle\)\n/);
  assert.match(text, /\n20\.12\.2026 Ben → Anna: 10,00 € \(400,00 ฿\)$/);
});
