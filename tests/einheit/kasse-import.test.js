// @ts-check
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { altdateiPruefen } from '../../app/js/altdatei.js';
import { istBuchung, istPerson, istReise } from '../../app/js/eintraege.js';
import { KassenFehler, kasseLaden } from '../../app/js/kasse.js';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

/** @typedef {import('../../app/js/altdatei.js').AltRoh} AltRoh */

/** @param {Partial<AltRoh['buchungen'][number]>} [felder] */
const buchung = (felder) => ({ von: 'Mia', text: 'Fähre', betrag: '30.0', waehrung: '€', zeitpunkt: 'Jul 3, 2024 9:07:00 AM', art: '0', fuer: [], ...felder });

/** @param {Partial<AltRoh>} [felder] */
const datei = (felder) =>
  altdateiPruefen({
    basis: '€',
    waehrungen: [{ name: '€', wert: '1.0' }, { name: 'Krone', wert: '11.25' }],
    personen: ['Mia', 'Jonas'],
    buchungen: [buchung(), buchung({ von: 'Jonas', text: 'Benzin', betrag: '225.0', waehrung: 'Krone', zeitpunkt: 'Jul 5, 2024 1:00:00 PM' })],
    ...felder,
  });

/** @param {[string, string][]} [mehr] */
const waehrungen = (mehr = []) => new Map([['€', 'EUR'], ['Krone', 'SEK'], ...mehr]);
/** @param {Partial<import('../../app/js/kasse.js').ImportAngaben>} [felder] */
const angaben = (felder) => ({ name: 'Schweden', waehrungen: waehrungen(), personen: new Map(), abschliessen: false, ...felder });

async function geraet() {
  const db = speicherImArbeitsspeicher();
  const umgebung = testUmgebung();
  return { db, umgebung, kasse: await kasseLaden(db, umgebung) };
}

/** @param {RegExp} meldung */
const kassenFehler = (meldung) => (/** @type {unknown} */ f) => f instanceof KassenFehler && meldung.test(f.message);

describe('Import aus der alten App: Vorschau', () => {
  test('zeigt Anzahl, Zeitraum, Summe und Salden und speichert nichts', async () => {
    const { db, kasse } = await geraet();
    const v = kasse.importVorschau(datei(), angaben());
    assert.deepEqual(v, {
      anzahl: 2,
      von: '2024-07-03',
      bis: '2024-07-05',
      basiswaehrung: 'EUR',
      summe: 5000,
      salden: [{ name: 'Mia', saldo: 500 }, { name: 'Jonas', saldo: -500 }],
      uebersprungen: [],
      doppelt: null,
    });
    assert.equal(db.daten.reisen?.size, 0);
    assert.equal(db.daten.personen?.size, 0);
  });

  test('fehlt eine Währung, wird danach gefragt', async () => {
    const { kasse } = await geraet();
    assert.throws(() => kasse.importVorschau(datei(), angaben({ waehrungen: new Map([['€', 'EUR'], ['Krone', '']]) })), kassenFehler(/Währung für „Krone“/));
    assert.throws(() => kasse.importVorschau(datei(), angaben({ waehrungen: new Map() })), kassenFehler(/Währung für „€“/));
  });

  test('eine Währung mit anderem Kurs kann nicht die Basiswährung sein, mit Kurs 1 schon', async () => {
    const { kasse } = await geraet();
    assert.throws(() => kasse.importVorschau(datei(), angaben({ waehrungen: waehrungen([['Krone', 'EUR']]) })), kassenFehler(/„Krone“.*nicht auch EUR/));
    const gleich = datei({ waehrungen: [{ name: 'Euro bar', wert: '1.0' }], buchungen: [buchung(), buchung({ waehrung: 'Euro bar' })] });
    assert.equal(kasse.importVorschau(gleich, angaben({ waehrungen: new Map([['€', 'EUR'], ['Euro bar', 'EUR']]) })).summe, 6000);
  });

  test('erst mit der Währung unbrauchbare Beträge werden gemeldet, zusammen mit denen aus der Datei', async () => {
    const { kasse } = await geraet();
    const d = datei({ buchungen: [buchung(), buchung({ text: 'winzig', betrag: '0.004' }), buchung({ text: 'riesig', betrag: '1.0E13' }), buchung({ text: 'ohne Tag', zeitpunkt: '?' }), buchung({ text: 'fast nichts', betrag: '0.01', waehrung: 'Krone' })] });
    const v = kasse.importVorschau(d, angaben());
    assert.equal(v.anzahl, 1);
    assert.deepEqual(v.uebersprungen.map((u) => u.beschreibung), ['ohne Tag', 'winzig', 'riesig', 'fast nichts']);
    assert.ok(v.uebersprungen.every((u) => u.grund !== '' && !u.grund.endsWith('.')));
  });

  test('Ausgaben mit 0 € kommen als Platzhalter mit, auch in fremder Währung', async () => {
    const { kasse } = await geraet();
    const d = datei({ buchungen: [buchung(), buchung({ text: 'Tauchkurs', betrag: '0.0' }), buchung({ text: 'Boot', betrag: '0.0', waehrung: 'Krone' })] });
    const v = kasse.importVorschau(d, angaben());
    assert.deepEqual([v.anzahl, v.summe, v.uebersprungen], [3, 3000, []]);
    const reise = await kasse.importUebernehmen(d, angaben());
    assert.equal(kasse.ausgabenOhneBetrag(kasse.reisen()[0]?.id ?? ''), 2, String(reise));
  });

  test('bleibt keine Ausgabe übrig, sind die Angaben leer und übernehmen geht nicht', async () => {
    const { db, kasse } = await geraet();
    const d = datei({ buchungen: [buchung({ zeitpunkt: '3.7.2024' })] });
    const v = kasse.importVorschau(d, angaben());
    assert.deepEqual([v.anzahl, v.von, v.bis, v.summe, v.uebersprungen.length], [0, null, null, 0, 1]);
    await assert.rejects(kasse.importUebernehmen(d, angaben()), kassenFehler(/Keine Ausgabe/));
    assert.equal(db.daten.reisen?.size, 0);
  });
});

describe('Import aus der alten App: Personen', () => {
  test('bekannte Personen stehen mit ihrer neuesten Reise da, neueste zuerst', async () => {
    const { kasse, umgebung } = await geraet();
    const alpen = await kasse.reiseAnlegen({ name: 'Alpen', basiswaehrung: 'EUR', personen: [{ name: 'Mia' }, { name: 'Ben' }] });
    umgebung.weiter(1000);
    const [mia = '', ben = ''] = alpen.personenIds;
    const rom = await kasse.reiseAnlegen({ name: 'Rom', basiswaehrung: 'EUR', personen: [{ name: 'Mia' }, { id: ben }] });
    assert.deepEqual(kasse.bekanntePersonen(), [
      { id: rom.personenIds[0], name: 'Mia', reise: 'Rom' },
      { id: ben, name: 'Ben', reise: 'Rom' },
      { id: mia, name: 'Mia', reise: 'Alpen' },
    ]);
  });

  test('zugeordnete Personen werden übernommen, andere neu angelegt', async () => {
    const { db, kasse } = await geraet();
    const alpen = await kasse.reiseAnlegen({ name: 'Alpen', basiswaehrung: 'EUR', personen: [{ name: 'Mia Sommer' }] });
    const mia = alpen.personenIds[0] ?? '';
    const { reise } = await kasse.importUebernehmen(datei(), angaben({ personen: new Map([['Mia', mia], ['Jonas', '']]) }));
    assert.equal(reise.personenIds[0], mia);
    assert.deepEqual(kasse.personenDerReise(reise).map((p) => p.name), ['Mia Sommer', 'Jonas']);
    assert.equal(db.daten.personen?.size, 2);
  });

  test('zwei Namen für dieselbe Person, doppelter Name und verschwundene Person werden abgelehnt', async () => {
    const { kasse } = await geraet();
    const alpen = await kasse.reiseAnlegen({ name: 'Alpen', basiswaehrung: 'EUR', personen: [{ name: 'jonas' }] });
    const jonas = alpen.personenIds[0] ?? '';
    assert.throws(() => kasse.importVorschau(datei(), angaben({ personen: new Map([['Mia', jonas], ['Jonas', jonas]]) })), kassenFehler(/„Mia“ und „Jonas“/));
    assert.throws(() => kasse.importVorschau(datei(), angaben({ personen: new Map([['Mia', jonas]]) })), kassenFehler(/doppelt/));
    assert.throws(() => kasse.importVorschau(datei(), angaben({ personen: new Map([['Mia', 'gibt-es-nicht']]) })), kassenFehler(/gibt es nicht mehr/));
  });

  test('zu lange Namen werden gekürzt', async () => {
    const { kasse } = await geraet();
    const lang = 'M'.repeat(60);
    const { reise } = await kasse.importUebernehmen(datei({ personen: [lang, 'Jonas'], buchungen: [buchung({ von: lang })] }), angaben());
    assert.equal(kasse.personenDerReise(reise)[0]?.name, `${'M'.repeat(39)}…`);
  });

  test('beim Kürzen eines Namens wird kein Emoji zerschnitten', async () => {
    const { kasse } = await geraet();
    const lang = `${'M'.repeat(38)}🍕🍕`;
    const { reise } = await kasse.importUebernehmen(datei({ personen: [lang, 'Jonas'], buchungen: [buchung({ von: lang })] }), angaben());
    assert.equal(kasse.personenDerReise(reise)[0]?.name, `${'M'.repeat(38)}…`);
  });
});

describe('Import aus der alten App: übernehmen', () => {
  test('Reise mit festem Kurs, Ausgaben mit Datum, Kurs und Kategorie; auch nach dem Neuladen', async () => {
    const { db, umgebung, kasse } = await geraet();
    const { reise, anzahl } = await kasse.importUebernehmen(datei(), angaben({ name: '  Schweden  2024 ' }));
    assert.equal(anzahl, 2);
    for (const k of [kasse, await kasseLaden(db, umgebung)]) {
      const r = k.reise(reise.id);
      assert.equal(r.name, 'Schweden 2024');
      assert.equal(r.basiswaehrung, 'EUR');
      assert.equal(r.abgeschlossen, undefined);
      assert.deepEqual(k.reiseWaehrungen(r.id), [{ code: 'SEK', kurs: '11.25' }]);
      const [benzin, faehre] = k.buchungenDerReise(r.id);
      assert.deepEqual(
        [benzin?.beschreibung, benzin?.betrag, benzin?.waehrung, benzin?.kurs, benzin?.betragBasis, benzin?.datum, benzin?.zeit, benzin?.kategorieVonHand],
        ['Benzin', 22500, 'SEK', '11.25', 2000, '2024-07-05', '13:00', false],
      );
      assert.equal(benzin?.kategorie, k.kategorieVorschlagen('Benzin'));
      assert.equal(faehre?.kurs, '1');
      assert.deepEqual([...k.abrechnung(r.id).salden.values()], [500, -500]);
    }
    assert.ok([...(db.daten.reisen?.values() ?? [])].every(istReise));
    assert.ok([...(db.daten.personen?.values() ?? [])].every(istPerson));
    assert.ok([...(db.daten.buchungen?.values() ?? [])].every(istBuchung));
  });

  test('gleich abschließen; die gewählte Reise bleibt gewählt und die alte steht hinter ihr', async () => {
    const { umgebung, kasse } = await geraet();
    const alpen = await kasse.reiseAnlegen({ name: 'Alpen', basiswaehrung: 'EUR', personen: [{ name: 'Anna' }] });
    umgebung.weiter(1000);
    const { reise } = await kasse.importUebernehmen(datei(), angaben({ abschliessen: true }));
    assert.equal(kasse.reiseStatus(reise.id), 'abgeschlossen');
    assert.equal(kasse.aktiveReise()?.id, alpen.id);
    assert.deepEqual(kasse.reisen().map((r) => r.name), ['Alpen', 'Schweden']);
  });

  test('Restcents fallen in der Vorschau wie in der fertigen Reise, egal wie die Datei sortiert ist', async () => {
    const liste = [1, 2, 3, 4].map((tag) => buchung({ betrag: '0.05', zeitpunkt: `Jul ${tag}, 2024 9:07:00 AM`, von: tag % 2 ? 'Mia' : 'Jonas', fuer: tag === 3 ? ['Jonas', 'Lena'] : [] }));
    const ergebnisse = [];
    for (const buchungen of [liste, [...liste].reverse()]) {
      const { kasse } = await geraet();
      const d = datei({ personen: ['Mia', 'Jonas', 'Lena'], buchungen });
      const vorschau = kasse.importVorschau(d, angaben()).salden.map((s) => s.saldo);
      const { reise } = await kasse.importUebernehmen(d, angaben());
      assert.deepEqual([...kasse.abrechnung(reise.id).salden.values()], vorschau);
      ergebnisse.push(vorschau);
    }
    assert.deepEqual(ergebnisse[0], ergebnisse[1]);
  });

  test('zwei Namen derselben Währung: gleicher Kurs bleibt fest, sonst Tageskurs, die Ausgaben behalten ihren', async () => {
    const { kasse } = await geraet();
    const d = (/** @type {string} */ wert) =>
      datei({ waehrungen: [{ name: '€', wert: '1.0' }, { name: 'Krone', wert: '11.25' }, { name: 'Krone Karte', wert }], buchungen: [buchung({ waehrung: 'Krone' }), buchung({ waehrung: 'Krone Karte' })] });
    const zuordnung = angaben({ waehrungen: waehrungen([['Krone Karte', 'SEK']]) });
    const gleich = await kasse.importUebernehmen(d('11.25'), zuordnung);
    assert.deepEqual(gleich.reise.waehrungen, [{ code: 'SEK', kurs: '11.25' }]);
    const verschieden = await kasse.importUebernehmen(d('11.5'), zuordnung);
    assert.deepEqual(verschieden.reise.waehrungen, [{ code: 'SEK', kurs: '' }]);
    assert.deepEqual(kasse.buchungenDerReise(verschieden.reise.id).map((b) => b.kurs).sort(), ['11.25', '11.5']);
  });

  test('schlägt das Speichern fehl oder fehlt der Name, bleibt alles beim Alten', async () => {
    const { db, kasse } = await geraet();
    await assert.rejects(kasse.importUebernehmen(datei(), angaben({ name: ' ' })), kassenFehler(/Namen/));
    db.schreibeMehrere = async () => {
      throw new Error('Speicher voll');
    };
    await assert.rejects(kasse.importUebernehmen(datei(), angaben()), /Speicher voll/);
    assert.equal(kasse.reisen().length, 0);
    assert.equal(kasse.personen.size, 0);
  });

  test('dieselbe Reise noch einmal wird erkannt, auch mit einer Ausgabe mehr; eine andere nicht', async () => {
    const { kasse } = await geraet();
    const { reise } = await kasse.importUebernehmen(datei(), angaben());
    assert.deepEqual(kasse.importVorschau(datei(), angaben()).doppelt, { name: 'Schweden', anzahl: 2 });
    const mehr = datei({ buchungen: [buchung(), buchung(), buchung({ text: 'Eis' })] });
    assert.deepEqual(kasse.importVorschau(mehr, angaben()).doppelt, { name: 'Schweden', anzahl: 1 });
    assert.equal(kasse.importVorschau(datei({ buchungen: [buchung({ zeitpunkt: 'Jul 3, 2025 9:07:00 AM' })] }), angaben()).doppelt, null);
    for (const b of kasse.buchungenDerReise(reise.id)) await kasse.buchungLoeschen(b.id);
    assert.equal(kasse.importVorschau(datei(), angaben()).doppelt, null);
  });
});
