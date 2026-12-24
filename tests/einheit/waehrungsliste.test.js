// @ts-check
/**
 * Die Währungen dürfen nicht vom Browser abhängen: Chrome für Android kennt nur etwa die Hälfte. Diese Datei stellt ein
 * solches Handy nach, bevor sie die Module lädt.
 */
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { speicherImArbeitsspeicher, testUmgebung } from './hilfen.js';

const land = new Intl.DisplayNames(['de'], { type: 'region' });
const echt = { supportedValuesOf: Intl.supportedValuesOf, DisplayNames: Intl.DisplayNames };
Object.assign(Intl, {
  supportedValuesOf: (/** @type {Intl.SupportedValueKey} */ art) => (art === 'currency' ? ['CHF', 'EUR', 'GBP', 'THB', 'USD'] : echt.supportedValuesOf(art)),
  DisplayNames: class {
    /** @param {string} code */
    of(code) {
      return code;
    }
  },
});
after(() => Object.assign(Intl, echt));

const { waehrungen, waehrungenSuchen, waehrungsName } = await import('../../app/js/geld.js');
const { kasseLaden } = await import('../../app/js/kasse.js');
const { waehrungVorschlagen } = await import('../../app/js/altdatei.js');

/**
 * Heutige Währungen aller bewohnten Länder und Gebiete (ISO 3166 und Kosovo), geprüft am 24.12.2026.
 * Das Kürzel der Währung gegen die amtliche Liste von ISO 4217, Stand 17.09.2026.
 */
const LAENDER =
  'AD EUR|AE AED|AF AFN|AG XCD|AI XCD|AL ALL|AM AMD|AO AOA|AR ARS|AS USD|AT EUR|AU AUD|AW AWG|AX EUR|AZ AZN|BA BAM|BB BBD|BD BDT|BE EUR|BF XOF|BG EUR|' +
  'BH BHD|BI BIF|BJ XOF|BL EUR|BM BMD|BN BND|BO BOB|BQ USD|BR BRL|BS BSD|BT BTN INR|BW BWP|BY BYN|BZ BZD|CA CAD|CC AUD|CD CDF|CF XAF|CG XAF|CH CHF|CI XOF|' +
  'CK NZD|CL CLP|CM XAF|CN CNY|CO COP|CR CRC|CU CUP|CV CVE|CW XCG|CX AUD|CY EUR|CZ CZK|DE EUR|DJ DJF|DK DKK|DM XCD|DO DOP|DZ DZD|EC USD|EE EUR|EG EGP|EH MAD|' +
  'ER ERN|ES EUR|ET ETB|FI EUR|FJ FJD|FK FKP|FM USD|FO DKK|FR EUR|GA XAF|GB GBP|GD XCD|GE GEL|GF EUR|GG GBP|GH GHS|GI GIP|GL DKK|GM GMD|GN GNF|GP EUR|GQ XAF|' +
  'GR EUR|GT GTQ|GU USD|GW XOF|GY GYD|HK HKD|HN HNL|HR EUR|HT HTG|HU HUF|ID IDR|IE EUR|IL ILS|IM GBP|IN INR|IQ IQD|IR IRR|IS ISK|IT EUR|JE GBP|JM JMD|JO JOD|' +
  'JP JPY|KE KES|KG KGS|KH KHR|KI AUD|KM KMF|KN XCD|KP KPW|KR KRW|KW KWD|KY KYD|KZ KZT|LA LAK|LB LBP|LC XCD|LI CHF|LK LKR|LR LRD|LS LSL ZAR|LT EUR|LU EUR|' +
  'LV EUR|LY LYD|MA MAD|MC EUR|MD MDL|ME EUR|MF EUR|MG MGA|MH USD|MK MKD|ML XOF|MM MMK|MN MNT|MO MOP|MP USD|MQ EUR|MR MRU|MS XCD|MT EUR|MU MUR|MV MVR|MW MWK|' +
  'MX MXN|MY MYR|MZ MZN|NA NAD ZAR|NC XPF|NE XOF|NF AUD|NG NGN|NI NIO|NL EUR|NO NOK|NP NPR|NR AUD|NU NZD|NZ NZD|OM OMR|PA PAB USD|PE PEN|PF XPF|PG PGK|PH PHP|' +
  'PK PKR|PL PLN|PM EUR|PN NZD|PR USD|PS ILS JOD|PT EUR|PW USD|PY PYG|QA QAR|RE EUR|RO RON|RS RSD|RU RUB|RW RWF|SA SAR|SB SBD|SC SCR|SD SDG|SE SEK|SG SGD|SH SHP|' +
  'SI EUR|SJ NOK|SK EUR|SL SLE|SM EUR|SN XOF|SO SOS|SR SRD|SS SSP|ST STN|SV USD|SX XCG|SY SYP|SZ SZL|TC USD|TD XAF|TG XOF|TH THB|TJ TJS|TK NZD|TL USD|TM TMT|' +
  'TN TND|TO TOP|TR TRY|TT TTD|TV AUD|TW TWD|TZ TZS|UA UAH|UG UGX|US USD|UY UYU|UZ UZS|VA EUR|VC XCD|VE VES|VG USD|VI USD|VN VND|VU VUV|WF XPF|WS WST|XK EUR|' +
  'YE YER|YT EUR|ZA ZAR|ZM ZMW|ZW ZWG USD';

describe('Währungen auf einem Handy, das nur wenige kennt', () => {
  const codes = (/** @type {string} */ begriff, auchFruehere = false) => waehrungenSuchen(begriff, auchFruehere).map((w) => w.code);

  test('alle stehen zur Wahl, jede mit deutschem Namen', () => {
    assert.equal(waehrungen().length, 153);
    assert.deepEqual(waehrungen(true).filter((w) => w.name === '' || w.name === w.code), []);
    assert.equal(new Set(waehrungen(true).map((w) => w.code)).size, waehrungen(true).length, 'keine doppelt');
    assert.equal(waehrungsName('GTQ'), 'Guatemaltekischer Quetzal');
    assert.equal(waehrungsName('XCG'), 'Karibischer Gulden');
  });

  test('Quetzal, Guatemala und GTQ finden den Quetzal', () => {
    for (const begriff of ['Quetzal', 'quetzales', 'Guatemala', 'GTQ']) assert.deepEqual(codes(begriff), ['GTQ'], begriff);
  });

  test('jedes Land findet seine heutigen Währungen', () => {
    const fehlt = LAENDER.split('|').flatMap((zeile) => {
      const [kuerzel = '', ...erwartet] = zeile.split(' ');
      const name = land.of(kuerzel) ?? '';
      return erwartet.filter((code) => !codes(name).includes(code)).map((code) => `${name} → ${code}`);
    });
    assert.deepEqual(fehlt, []);
  });

  test('jede Währung gehört zu einem Land', () => {
    const benutzt = new Set(LAENDER.split('|').flatMap((zeile) => zeile.split(' ').slice(1)));
    assert.deepEqual(waehrungen().filter((w) => !benutzt.has(w.code)).map((w) => w.code), []);
  });

  const gelaeufig = [
    ['Zloty', 'PLN'], ['Kronen', 'CZK'], ['Rupien', 'IDR'], ['England', 'GBP'], ['USA', 'USD'], ['Holland', 'EUR'], ['Südkorea', 'KRW'], ['Korea', 'KRW'],
    ['Dubai', 'AED'], ['Elfenbeinküste', 'XOF'], ['Kapverden', 'CVE'], ['Burma', 'MMK'], ['US$', 'USD'],
  ];
  for (const [begriff = '', erster] of gelaeufig) {
    test(`„${begriff}“ findet zuerst ${erster}`, () => assert.equal(codes(begriff)[0], erster));
  }

  test('abgeschaffte nur auf Wunsch und hinter den heutigen', () => {
    assert.deepEqual(codes('Litas'), []);
    assert.deepEqual(codes('Litas', true), ['LTL']);
    assert.deepEqual(codes('Litauen'), ['EUR']);
    assert.deepEqual(codes('Litauen', true), ['EUR', 'LTL']);
    assert.deepEqual(codes('Türkei', true), ['TRY', 'TRL']);
    assert.equal(waehrungsName('TRL'), 'Türkische Lira (bis 2005)');
  });

  test('Reise und Ausgabe in Quetzal anlegen; ein erfundenes Kürzel nicht', async () => {
    const kasse = await kasseLaden(speicherImArbeitsspeicher(), testUmgebung());
    const reise = await kasse.reiseAnlegen({ name: 'Antigua', basiswaehrung: 'GTQ', personen: [{ name: 'Mia' }] });
    assert.equal(reise.basiswaehrung, 'GTQ');
    await assert.rejects(kasse.reiseAnlegen({ name: 'Nirgendwo', basiswaehrung: 'XYZ', personen: [{ name: 'Mia' }] }), /unbekannt/);
  });

  const vorschlaege = [
    ['Quetzal', 'GTQ'], ['Quetzales', 'GTQ'], ['Qz', 'GTQ'], ['Q', 'GTQ'], ['Guatemala', 'GTQ'], ['Zloty', 'PLN'], ['US$', 'USD'], ['Yen', 'JPY'], ['Leva', 'BGN'],
    ['Litas', 'LTL'], ['DM', 'DEM'], ['Peseten', 'ESP'], ['Lira', 'TRY'], ['Türkische Lira', 'TRY'], ['TRL', 'TRL'],
    // Mehrere passen, auch wenn nur eine davon heute gilt: lieber fragen.
    ['Kronen', ''], ['Rupien', ''], ['Escudo', ''], ['Mark', ''], ['Gulden', ''], ['Kroatien', ''],
  ];
  for (const [name = '', code] of vorschlaege) {
    test(`Import: „${name}“ → ${code || 'nachfragen'}`, () => assert.equal(waehrungVorschlagen(name), code));
  }
});
