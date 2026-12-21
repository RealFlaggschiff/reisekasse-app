// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { KassenFehler, kasseLaden } from '../../app/js/kasse.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

async function neueKasse() {
  const db = speicherImArbeitsspeicher();
  const umgebung = testUmgebung();
  const kasse = await kasseLaden(db, umgebung);
  return { db, umgebung, kasse };
}

/** @param {import('../../app/js/kasse.js').Kasse} kasse */
function namenDerAktivenReise(kasse) {
  const reise = kasse.aktiveReise();
  assert.ok(reise);
  return kasse.personenDerReise(reise).map((p) => p.name);
}

describe('Reise anlegen', () => {
  test('legt Reise und Personen an, speichert sie und wählt die Reise', async () => {
    const { db, kasse } = await neueKasse();
    const reise = await kasse.reiseAnlegen({ name: ' Thailand 2027 ', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben ' }] });
    assert.equal(reise.name, 'Thailand 2027');
    assert.equal(kasse.aktiveReise()?.id, reise.id);
    assert.deepEqual(namenDerAktivenReise(kasse), ['Anna', 'Ben']);
    assert.equal(db.daten.reisen.size, 1);
    assert.equal(db.daten.personen.size, 2);

    const neuGeladen = await kasseLaden(db, testUmgebung());
    assert.equal(neuGeladen.aktiveReise()?.name, 'Thailand 2027');
    assert.deepEqual(namenDerAktivenReise(neuGeladen), ['Anna', 'Ben']);
  });

  test('übernimmt Personen aus früheren Reisen, ohne sie doppelt anzulegen', async () => {
    const { db, kasse } = await neueKasse();
    const erste = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }] });
    const anna = kasse.personenDerReise(erste)[0];
    assert.ok(anna);
    const zweite = await kasse.reiseAnlegen({ name: 'Wien', basiswaehrung: 'EUR', personen: [{ id: anna.id }, { name: 'Carla' }] });
    assert.equal(db.daten.personen.size, 3);
    assert.deepEqual(kasse.personenDerReise(zweite).map((p) => p.name), ['Anna', 'Carla']);
    assert.deepEqual(kasse.personenAusFrueherenReisen(zweite).map((p) => p.name), ['Ben']);
  });

  const ungueltig = [
    { name: 'ohne Namen', eingabe: { name: '  ', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] }, meldung: /Namen/ },
    { name: 'ohne Personen', eingabe: { name: 'Rom', basiswaehrung: 'EUR', personen: [] }, meldung: /Person/ },
    { name: 'Person ohne Namen', eingabe: { name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: ' ' }] }, meldung: /Namen/ },
    { name: 'Name doppelt', eingabe: { name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'anna ' }] }, meldung: /doppelt/ },
    { name: 'unbekannte Währung', eingabe: { name: 'Rom', basiswaehrung: 'XYZ', personen: [{ name: 'Anna' }] }, meldung: /Währung/ },
    { name: 'kleingeschriebene Währung', eingabe: { name: 'Rom', basiswaehrung: 'eur', personen: [{ name: 'Anna' }] }, meldung: /Währung/ },
    { name: 'zu langer Name', eingabe: { name: 'R'.repeat(61), basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] }, meldung: /lang/ },
    { name: 'unbekannte Person', eingabe: { name: 'Rom', basiswaehrung: 'EUR', personen: [{ id: 'gibt-es-nicht' }] }, meldung: /Person/ },
  ];
  for (const { name, eingabe, meldung } of ungueltig) {
    test(`abgelehnt: ${name}`, async () => {
      const { db, kasse } = await neueKasse();
      await assert.rejects(kasse.reiseAnlegen(eingabe), (f) => f instanceof KassenFehler && meldung.test(f.message));
      assert.equal(db.daten.reisen.size, 0);
      assert.equal(db.daten.personen.size, 0);
    });
  }

  test('Umlaute und Sonderzeichen in Namen bleiben erhalten', async () => {
    const { kasse } = await neueKasse();
    await kasse.reiseAnlegen({ name: 'Öland & Bornholm', basiswaehrung: 'SEK', personen: [{ name: 'Jürgen' }, { name: 'Zoë <b>' }] });
    assert.equal(kasse.aktiveReise()?.name, 'Öland & Bornholm');
    assert.deepEqual(namenDerAktivenReise(kasse), ['Jürgen', 'Zoë <b>']);
  });
});

describe('Reisen wechseln und ändern', () => {
  test('ohne Auswahl ist die neueste Reise aktiv, die Auswahl bleibt gespeichert', async () => {
    const { db, umgebung, kasse } = await neueKasse();
    const rom = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] });
    umgebung.weiter(1000);
    await kasse.reiseAnlegen({ name: 'Wien', basiswaehrung: 'EUR', personen: [{ name: 'Ben' }] });
    assert.deepEqual(kasse.reisen().map((r) => r.name), ['Wien', 'Rom']);
    await kasse.reiseWaehlen(rom.id);
    assert.equal((await kasseLaden(db, testUmgebung())).aktiveReise()?.name, 'Rom');
  });

  test('umbenennen und Basiswährung ändern, solange es keine Ausgaben gibt', async () => {
    const { kasse } = await neueKasse();
    const reise = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] });
    await kasse.reiseAendern(reise.id, { name: 'Rom 2027', basiswaehrung: 'CHF' });
    assert.equal(kasse.aktiveReise()?.name, 'Rom 2027');
    assert.equal(kasse.aktiveReise()?.basiswaehrung, 'CHF');
    await assert.rejects(kasse.reiseAendern(reise.id, { name: '' }), KassenFehler);
  });
});

describe('Personen einer Reise', () => {
  test('hinzufügen, übernehmen, umbenennen und Reihenfolge bleibt', async () => {
    const { kasse } = await neueKasse();
    const alt = await kasse.reiseAnlegen({ name: 'Alt', basiswaehrung: 'EUR', personen: [{ name: 'Dora' }] });
    const reise = await kasse.reiseAnlegen({ name: 'Neu', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] });
    await kasse.personHinzufuegen(reise.id, 'Ben');
    const dora = kasse.personenDerReise(alt)[0];
    assert.ok(dora);
    await kasse.personUebernehmen(reise.id, dora.id);
    assert.deepEqual(namenDerAktivenReise(kasse), ['Anna', 'Ben', 'Dora']);
    await kasse.personUmbenennen(dora.id, 'Dorothea');
    assert.deepEqual(namenDerAktivenReise(kasse), ['Anna', 'Ben', 'Dorothea']);
    assert.deepEqual(kasse.personenDerReise(alt).map((p) => p.name), ['Dorothea']);
  });

  test('doppelte Namen in einer Reise werden abgelehnt, auch beim Umbenennen', async () => {
    const { kasse } = await neueKasse();
    const reise = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }] });
    await assert.rejects(kasse.personHinzufuegen(reise.id, ' ANNA'), /doppelt/);
    const ben = kasse.personenDerReise(reise)[1];
    assert.ok(ben);
    await assert.rejects(kasse.personUmbenennen(ben.id, 'anna'), /doppelt/);
  });

  test('entfernen geht nur ohne Buchungen; „ich bin“ wird dabei zurückgesetzt', async () => {
    const { kasse } = await neueKasse();
    const reise = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }] });
    const [anna, ben] = kasse.personenDerReise(reise);
    assert.ok(anna && ben);
    await kasse.ichBinSetzen(reise.id, ben.id);
    assert.equal(kasse.ichBin(reise.id)?.name, 'Ben');
    await kasse.personEntfernen(reise.id, ben.id);
    assert.deepEqual(namenDerAktivenReise(kasse), ['Anna']);
    assert.equal(kasse.ichBin(reise.id), undefined);
    await assert.rejects(kasse.personEntfernen(reise.id, anna.id), /letzte/);
  });

  test('„ich bin“ bleibt nach dem Neuladen und lässt sich wieder aufheben', async () => {
    const { db, kasse } = await neueKasse();
    const reise = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] });
    const anna = kasse.personenDerReise(reise)[0];
    assert.ok(anna);
    await kasse.ichBinSetzen(reise.id, anna.id);
    assert.equal((await kasseLaden(db, testUmgebung())).ichBin(reise.id)?.name, 'Anna');
    await kasse.ichBinSetzen(reise.id, null);
    assert.equal(kasse.ichBin(reise.id), undefined);
  });
});

describe('Kurzinfo für die Reisenübersicht', () => {
  /**
   * @param {import('../../app/js/kasse.js').Kasse} kasse
   * @param {import('../../app/js/eintraege.js').Reise} reise
   * @param {Partial<import('../../app/js/kasse.js').Entwurf>} angaben
   */
  const buchen = (kasse, reise, angaben) =>
    kasse.buchungSpeichern({
      reiseId: reise.id,
      art: 'ausgabe',
      datum: '2026-12-20',
      beschreibung: '',
      betrag: 1000,
      bezahltVon: reise.personenIds[0] ?? '',
      fuerPersonen: [...reise.personenIds],
      ...angaben,
    });

  test('leere Reise: kein Zeitraum, Summe 0, ohne „ich bin“ kein eigener Saldo', async () => {
    const { kasse } = await neueKasse();
    const reise = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }] });
    assert.deepEqual(kasse.reiseKurzinfo(reise.id), { von: null, bis: null, personen: 2, summe: 0, eigenerSaldo: null, status: 'laeuft' });
  });

  test('Zeitraum aus erster und letzter Ausgabe, unsortiert erfasst; Zahlungen zählen nicht', async () => {
    const { kasse } = await neueKasse();
    const reise = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }, { name: 'Ben' }, { name: 'Carla' }] });
    const [anna, ben] = reise.personenIds;
    await buchen(kasse, reise, { datum: '2026-12-22', betrag: 3000 });
    await buchen(kasse, reise, { datum: '2026-12-18', betrag: 900, bezahltVon: ben });
    await buchen(kasse, reise, { art: 'zahlung', datum: '2026-12-30', betrag: 500, bezahltVon: ben, fuerPersonen: [anna ?? ''] });
    await kasse.ichBinSetzen(reise.id, ben ?? '');

    const info = kasse.reiseKurzinfo(reise.id);
    assert.equal(info.von, '2026-12-18');
    assert.equal(info.bis, '2026-12-22');
    assert.equal(info.personen, 3);
    assert.equal(info.summe, 3900);
    // Ben: bezahlt 900 + Zahlung 500, Anteil 1300 → +100
    assert.equal(info.eigenerSaldo, 100);
  });

  test('gelöschte Ausgaben zählen nicht, eine gelöschte Reise wirft', async () => {
    const { kasse } = await neueKasse();
    const reise = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] });
    const weg = await buchen(kasse, reise, { datum: '2026-11-01' });
    await buchen(kasse, reise, { datum: '2026-12-01' });
    await kasse.buchungLoeschen(weg.id);
    assert.equal(kasse.reiseKurzinfo(reise.id).von, '2026-12-01');
    assert.throws(() => kasse.reiseKurzinfo('gibt-es-nicht'), KassenFehler);
  });
});
