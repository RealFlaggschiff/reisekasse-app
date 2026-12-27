// @ts-check
/**
 * Ansicht „Ausgabe erfassen“ und „bearbeiten“, auch für Zahlungen.
 * Ziel: Betrag, Beschreibung, Speichern – alles andere ist sinnvoll vorbelegt (R9).
 */
import { tagKurz } from '../datum.js';
import { betragAlsEingabe, betragAnzeigen, betragLesen, GeldFehler, kursAnzeigen, kursLesen, umrechnen } from '../geld.js';
import { zahlerVon } from '../berechnung.js';
import { KassenFehler, KONTO_NAME } from '../kasse.js';
import { kategorie, SONSTIGES } from '../kategorien.js';
import { KursFehler } from '../kurse.js';
import { abschlussKarte, aufzaehlung, ausfuehren, kategorieChips } from './bausteine.js';
import { h } from './dom.js';
import { reiseFormularKopf } from './kopf.js';
import { waehrungsWahl } from './waehrungswahl.js';

/**
 * @param {import('./app.js').Kontext} kontext
 * @param {string} parameter ID der Buchung beim Bearbeiten, sonst leer.
 * @returns {import('./app.js').Seite}
 */
export function erfassenAnsicht(kontext, parameter) {
  const { kasse } = kontext;
  const reise = kasse.aktiveReise();
  if (!reise) return { inhalt: h('div') };
  const kopf = reiseFormularKopf(reise);
  const reiseId = reise.id;
  const personen = kasse.personenDerReise(reise);
  const code = reise.basiswaehrung;
  const fehler = h('p', { class: 'fehler', role: 'alert', id: 'fehler' });

  /** @type {import('../eintraege.js').Buchung | undefined} */
  let vorhanden;
  if (parameter) {
    try {
      vorhanden = kasse.buchung(parameter);
    } catch (f) {
      if (!(f instanceof KassenFehler)) throw f;
      return { kopf, inhalt: h('div', { class: 'inhalt' }, h('h1', {}, 'Ausgabe'), h('p', { class: 'fehler' }, f.message)) };
    }
  }
  // In einer abgeschlossenen Reise lässt sich eine Buchung nur ansehen (6a).
  const zu = Boolean(reise.abgeschlossen);
  if (zu && !vorhanden) return { kopf, inhalt: h('div', { class: 'inhalt' }, h('h1', {}, 'Neue Ausgabe'), abschlussKarte(kontext, reise)) };
  const vorbelegung = kasse.vorbelegung(reise.id, kontext.jetzt());
  const art = vorhanden?.art ?? 'ausgabe';
  let bezahltVon = vorhanden?.bezahltVon ?? vorbelegung.bezahltVon;
  let vonKonto = vorhanden ? zahlerVon(vorhanden).length > 1 : vorbelegung.vonKonto;
  const konto = kasse.konto(reiseId);
  const kontoInhaber = konto?.ein ? konto.inhaber : [];
  // Beim Bearbeiten gelten die Inhaber von damals, auch wenn das Konto inzwischen aus oder anders ist.
  const zahlendeInhaber = vorhanden && vonKonto ? zahlerVon(vorhanden) : kontoInhaber;
  const bekommendeInhaber = art === 'zahlung' && vorhanden && vorhanden.fuerPersonen.length > 1 ? vorhanden.fuerPersonen : kontoInhaber;
  /** @type {Set<string>} */
  const fuer = new Set(vorhanden?.fuerPersonen ?? vorbelegung.fuerPersonen);
  let waehrung = vorhanden?.waehrung ?? vorbelegung.waehrung;

  const betrag = h('input', {
    id: 'betrag',
    class: 'betrag',
    type: 'text',
    inputMode: 'decimal',
    autocomplete: 'off',
    placeholder: betragAlsEingabe(0, waehrung),
    value: vorhanden ? betragAlsEingabe(vorhanden.betrag, vorhanden.waehrung) : '',
    'aria-label': 'Betrag',
    oninput: () => vorschauZeichnen(),
    // Beim Nachtragen ersetzt die erste Ziffer die 0,00, statt daneben zu landen.
    onclick: () => {
      if (betrag.value === betragAlsEingabe(0, waehrung)) betrag.select();
    },
  });
  // Oben die Währungen der Reise, alle anderen über die Suche; eine davon kommt beim Speichern zur Reise dazu.
  const reiseWaehrungen = kasse.reiseWaehrungen(reise.id);
  const waehrungFeld = waehrungsWahl({
    id: 'waehrung',
    gewaehlt: waehrung,
    klasse: 'fest auswahl kurz',
    name: 'Währung',
    beschriftung: (gewaehlt) => gewaehlt,
    derReise: [code, ...reiseWaehrungen.map((w) => w.code)],
    beiWahl: (gewaehlt) => {
      // Dieselbe Währung noch einmal: ein von Hand eingegebener Kurs bleibt stehen.
      if (gewaehlt === waehrung) return;
      waehrung = gewaehlt;
      betrag.placeholder = betragAlsEingabe(0, waehrung);
      kursLaden();
    },
  });

  // Kurs (R3): geholt, gespeichert mit der Ausgabe oder von Hand eingegeben.
  /** @type {string | null} Geholter oder gespeicherter Kurs, solange nicht von Hand eingegeben wird. */
  let kurs = null;
  let vonHand = false;
  /** Der Kurs gehört zur Ausgabe (R3): Beim Bearbeiten gilt er weiter, bis der Nutzer ausdrücklich einen neuen holt. */
  let gespeicherterKursGilt = Boolean(vorhanden && vorhanden.waehrung !== code);
  /** @type {Promise<void>} */
  let kursAbruf = Promise.resolve();
  let abrufNummer = 0;
  const kursInfo = h('p', { class: 'leise', id: 'kurs-info', 'aria-live': 'polite' });
  const kursEingabe = h('input', {
    id: 'kurs',
    type: 'text',
    inputMode: 'decimal',
    autocomplete: 'off',
    oninput: () => vorschauZeichnen(),
  });
  const kursEingabeZeile = h('label', { class: 'kurs-eingabe', hidden: true }, h('span', { id: 'kurs-vorn' }), kursEingabe, h('span', { id: 'kurs-hinten' }));
  const kursAendern = h('button', { type: 'button', class: 'link', id: 'kurs-aendern', onclick: () => vonHandEingeben(kurs) }, 'Kurs ändern');
  const kursHolen = h(
    'button',
    {
      type: 'button',
      class: 'link',
      id: 'kurs-holen',
      hidden: true,
      onclick: () => {
        gespeicherterKursGilt = false;
        kursLaden();
      },
    },
    'Kurs zum Datum holen',
  );
  const kursZeile = h('div', { class: 'kurszeile', id: 'kurszeile' }, kursInfo, kursEingabeZeile, kursAendern, kursHolen);
  const umgerechnet = h('p', { class: 'umgerechnet', id: 'umgerechnet' });

  /** @param {string | null} vorschlag */
  function vonHandEingeben(vorschlag) {
    vonHand = true;
    kursEingabe.value = vorschlag ? vorschlag.replace('.', ',') : '';
    kursEingabeZeile.hidden = false;
    kursAendern.hidden = true;
    kursHolen.hidden = true;
    const vorn = kursEingabeZeile.querySelector('#kurs-vorn');
    const hinten = kursEingabeZeile.querySelector('#kurs-hinten');
    if (vorn) vorn.textContent = `1 ${code} =`;
    if (hinten) hinten.textContent = waehrung;
    vorschauZeichnen();
  }

  /** Zeigt oder versteckt die Kurszeile und holt bei Bedarf den Kurs zum Datum. */
  function kursLaden() {
    const nummer = ++abrufNummer;
    vonHand = false;
    kurs = null;
    kursEingabeZeile.hidden = true;
    kursAendern.hidden = true;
    kursHolen.hidden = true;
    kursZeile.hidden = waehrung === code;
    if (gespeicherterKursGilt && vorhanden && waehrung === vorhanden.waehrung) {
      kurs = vorhanden.kurs;
      kursInfo.textContent = `1 ${code} = ${kursAnzeigen(kurs)} ${waehrung} · mit der Ausgabe gespeichert`;
      kursAendern.hidden = false;
      kursHolen.hidden = false;
    }
    const fest = reiseWaehrungen.find((w) => w.code === waehrung)?.kurs;
    if (kurs === null && fest) {
      kurs = fest;
      kursInfo.textContent = `1 ${code} = ${kursAnzeigen(fest)} ${waehrung} · fester Kurs der Reise`;
      kursAendern.hidden = false;
    }
    vorschauZeichnen();
    if (waehrung === code || kurs !== null) return;
    kursInfo.textContent = 'Kurs wird geholt …';
    const fuerWaehrung = waehrung;
    kursAbruf = kontext.kurse.kurs(code, fuerWaehrung, datum.value || vorbelegung.datum).then(
      (a) => {
        if (nummer !== abrufNummer) return;
        kurs = a.kurs;
        const herkunft = `${a.quelle}, ${tagKurz(a.kursDatum)}`;
        kursInfo.textContent = a.alt
          ? `1 ${code} = ${kursAnzeigen(a.kurs)} ${fuerWaehrung} · kein Netz, letzter bekannter Kurs (${herkunft})`
          : `1 ${code} = ${kursAnzeigen(a.kurs)} ${fuerWaehrung} · ${herkunft}`;
        kursAendern.hidden = false;
        vorschauZeichnen();
      },
      (/** @type {unknown} */ f) => {
        if (nummer !== abrufNummer) return;
        if (f instanceof KursFehler) {
          kursInfo.textContent = f.message;
        } else {
          kursInfo.textContent = 'Der Kurs ließ sich nicht holen. Bitte den Kurs eingeben.';
          console.error(f);
        }
        vonHandEingeben(null);
      },
    );
  }

  /**
   * Kurs, mit dem gespeichert würde: 1 in der Basiswährung, sonst eingegeben oder geholt.
   * @returns {string | null} null, solange keiner da ist
   */
  function aktuellerKurs() {
    if (waehrung === code) return '1';
    if (vonHand) return kursEingabe.value.trim() === '' ? null : kursLesen(kursEingabe.value);
    return kurs;
  }
  const beschreibung = h('input', {
    id: 'beschreibung',
    type: 'text',
    maxLength: 100,
    autocomplete: 'off',
    enterKeyHint: 'done',
    placeholder: art === 'zahlung' ? 'Ausgleich' : 'Abendessen',
    value: vorhanden?.beschreibung ?? '',
    oninput: () => kategorieZeichnen(),
  });

  // Kategorie (5a, 5b): folgt der Beschreibung, bis der Nutzer selbst eine wählt. Nur Ausgaben haben eine.
  /** Selbst gewählt, beim Bearbeiten auch schon früher; dann überschreibt die App nichts mehr. */
  let kategorieSelbst = Boolean(vorhanden?.kategorieVonHand && vorhanden.kategorie);
  let kategorieId = kategorieSelbst ? (vorhanden?.kategorie ?? SONSTIGES) : SONSTIGES;
  /** Nur eine in diesem Formular getroffene Wahl geht an die Kasse; eine frühere behält die Kasse selbst. */
  let kategorieNeuGewaehlt = false;
  let kategorienOffen = false;
  const kategorieKnopf = h('button', {
    type: 'button',
    class: 'link kategorie-wahl',
    id: 'kategorie',
    'aria-expanded': 'false',
    'aria-controls': 'kategorien',
    onclick: () => kategorienZeigen(!kategorienOffen),
  });
  const kategorieListe = h('div', { class: 'chips kategorien', id: 'kategorien', role: 'group', 'aria-label': 'Kategorie', hidden: true });

  /** @param {boolean} offen */
  function kategorienZeigen(offen) {
    kategorienOffen = offen;
    kategorieListe.hidden = !offen;
    kategorieKnopf.setAttribute('aria-expanded', String(offen));
    kategorieZeichnen();
  }

  function kategorieZeichnen() {
    if (!kategorieSelbst) kategorieId = kasse.kategorieVorschlagen(beschreibung.value);
    const k = kategorie(kategorieId);
    kategorieKnopf.replaceChildren(`${k.symbol} ${k.name}`, ...(kategorieSelbst ? [] : [h('span', { class: 'leise' }, ' · automatisch')]));
    if (!kategorienOffen) return;
    kategorieListe.replaceChildren(
      ...kategorieChips(k.id, (id) => {
        kategorieId = id;
        kategorieSelbst = true;
        kategorieNeuGewaehlt = true;
        kategorienZeigen(false);
      }),
    );
  }
  const datum = h('input', {
    id: 'datum',
    type: 'date',
    value: vorhanden?.datum ?? vorbelegung.datum,
    required: true,
    onchange: () => {
      if (!vonHand && waehrung !== code) kursLaden();
    },
  });
  const zeit = h('input', { id: 'zeit', type: 'time', value: vorhanden ? (vorhanden.zeit ?? '') : vorbelegung.zeit });
  const zahlerChips = h('div', { class: 'chips', id: 'bezahlt-von', role: 'group', 'aria-label': art === 'zahlung' ? 'Von' : 'Bezahlt von' });
  const fuerChips = h('div', { class: 'chips', id: 'fuer', role: 'group', 'aria-label': art === 'zahlung' ? 'An' : 'Für wen' });
  const kontoZahlt = h(
    'p',
    { class: 'leise', id: 'konto-zahlt' },
    `Zählt für ${aufzaehlung(personen.filter((p) => zahlendeInhaber.includes(p.id)).map((p) => p.name))} zu gleichen Teilen.`,
  );
  const vorschau = h('p', { class: 'leise', id: 'vorschau', 'aria-live': 'polite' });

  function chipsZeichnen() {
    /** @param {string} text @param {boolean} an @param {() => void} beiTipp */
    const chip = (text, an, beiTipp) =>
      h(
        'button',
        {
          type: 'button',
          class: 'chip',
          'aria-pressed': String(an),
          onclick: () => {
            beiTipp();
            chipsZeichnen();
          },
        },
        text,
      );
    zahlerChips.replaceChildren(
      ...personen.map((p) =>
        chip(p.name, !vonKonto && p.id === bezahltVon, () => {
          vonKonto = false;
          bezahltVon = p.id;
        }),
      ),
      ...(zahlendeInhaber.length > 1 ? [chip(KONTO_NAME, vonKonto, () => (vonKonto = true))] : []),
    );
    kontoZahlt.hidden = !vonKonto;
    // Eine Zahlung an mehrere ging an das gemeinsame Konto; dann ist kein einzelner Name gewählt.
    const anKonto = art === 'zahlung' && fuer.size > 1;
    fuerChips.replaceChildren(
      ...personen.map((p) =>
        chip(p.name, !anKonto && fuer.has(p.id), () => {
          if (art === 'zahlung') fuer.clear();
          if (fuer.has(p.id)) fuer.delete(p.id);
          else fuer.add(p.id);
        }),
      ),
      ...(art === 'zahlung' && bekommendeInhaber.length > 1
        ? [
            chip(KONTO_NAME, anKonto, () => {
              fuer.clear();
              for (const id of bekommendeInhaber) fuer.add(id);
            }),
          ]
        : []),
    );
    vorschauZeichnen();
  }

  /** Zeigt, wie viel jede ausgewählte Person trägt (Live-Vorschau). */
  function vorschauZeichnen() {
    vorschau.textContent = '';
    umgerechnet.textContent = '';
    let cent;
    try {
      const k = aktuellerKurs();
      if (k === null) return;
      cent = umrechnen(betragLesen(betrag.value, waehrung), waehrung, k, code);
    } catch (f) {
      if (f instanceof GeldFehler) return;
      throw f;
    }
    if (cent <= 0) return;
    if (waehrung !== code) umgerechnet.textContent = `= ${betragAnzeigen(cent, code)}`;
    if (art === 'zahlung' || fuer.size === 0) return;
    const anteile = kasse.anteileVorschau(reiseId, cent, [...fuer], vorhanden?.id);
    const werte = [...anteile.values()];
    const kleinster = Math.min(...werte);
    const mehr = [...anteile].filter(([, w]) => w > kleinster).map(([id]) => kasse.personen.get(id)?.name ?? '');
    const teile = [fuer.size === 1 ? `Trägt allein ${betragAnzeigen(cent, code)}` : `Je Person ${betragAnzeigen(kleinster, code)}`];
    if (mehr.length > 0) teile.push(`(${mehr.join(', ')} ${betragAnzeigen(kleinster + 1, code)})`);
    vorschau.textContent = teile.join(' ');
  }

  /** @param {boolean} alle */
  const alleOderKeiner = (alle) => {
    fuer.clear();
    if (alle) for (const p of personen) fuer.add(p.id);
    chipsZeichnen();
  };

  let loeschenBestaetigen = false;
  const loeschen = vorhanden
    ? h(
        'button',
        {
          type: 'button',
          class: 'gefahr',
          id: 'loeschen',
          onclick: (/** @type {MouseEvent} */ e) => {
            const knopf = /** @type {HTMLButtonElement} */ (e.currentTarget);
            if (!loeschenBestaetigen) {
              loeschenBestaetigen = true;
              knopf.textContent = 'Wirklich löschen?';
              setTimeout(() => {
                loeschenBestaetigen = false;
                knopf.textContent = 'Löschen';
              }, 4000);
              return;
            }
            void ausfuehren(fehler, async () => {
              if (!vorhanden) return;
              const id = vorhanden.id;
              await kasse.buchungLoeschen(id);
              const was = art === 'zahlung' ? 'Zahlung' : vorhanden.beschreibung || 'Ausgabe';
              kontext.rueckgaengigAnbieten(`${was} gelöscht`, async () => {
                try {
                  await kasse.buchungWiederherstellen(id);
                  kontext.melde(`${was} ist wieder da.`);
                } catch (f) {
                  if (!(f instanceof KassenFehler)) console.error(f);
                  kontext.melde(f instanceof KassenFehler ? f.message : 'Das hat nicht geklappt. Bitte noch einmal versuchen.');
                }
                kontext.neuZeichnen();
              });
              kontext.gehe('ausgaben', { ersetzen: true });
            });
          },
        },
        'Löschen',
      )
    : null;

  const speichernKnopf = h('button', { type: 'submit', class: 'haupt', id: 'speichern' }, 'Speichern');
  const titel = zu ? (art === 'zahlung' ? 'Zahlung' : 'Ausgabe') : vorhanden ? (art === 'zahlung' ? 'Zahlung bearbeiten' : 'Ausgabe bearbeiten') : 'Neue Ausgabe';
  const formular = h(
    'form',
    {
      class: 'inhalt',
      novalidate: true,
      onsubmit: (/** @type {SubmitEvent} */ e) => {
        e.preventDefault();
        if (speichernKnopf.disabled) return;
        speichernKnopf.disabled = true;
        void ausfuehren(fehler, async () => {
          if (waehrung !== code && !vonHand && kurs === null) speichernKnopf.textContent = 'Kurs wird geholt …';
          await kursAbruf;
          speichernKnopf.textContent = 'Speichern';
          let cent;
          let k;
          try {
            cent = betragLesen(betrag.value, waehrung);
          } catch (f) {
            if (f instanceof GeldFehler) {
              fehler.textContent = f.message;
              betrag.focus();
              return;
            }
            throw f;
          }
          try {
            k = aktuellerKurs() ?? undefined;
          } catch (f) {
            if (f instanceof GeldFehler) {
              fehler.textContent = f.message;
              kursEingabe.focus();
              return;
            }
            throw f;
          }
          await kasse.buchungSpeichern(
            {
              reiseId: reise.id, art, datum: datum.value, zeit: zeit.value, beschreibung: beschreibung.value, betrag: cent, waehrung, kurs: k, bezahltVon, vonKonto, kontoInhaber, fuerPersonen: [...fuer],
              basiswaehrung: code,
              kategorie: kategorieNeuGewaehlt ? kategorieId : undefined,
            },
            vorhanden?.id,
          );
          kontext.melde('Gespeichert.');
          kontext.gehe('ausgaben', { ersetzen: true });
        }).finally(() => {
          speichernKnopf.disabled = false;
          speichernKnopf.textContent = 'Speichern';
        });
      },
    },
    h('h1', {}, titel),
    zu ? abschlussKarte(kontext, reise) : null,
    h(
      'fieldset',
      { class: 'bereich', disabled: zu },
      h('div', { class: 'zeile' }, betrag, waehrungFeld.knopf),
      waehrungFeld.bereich,
      kursZeile,
      umgerechnet,
      vorschau,
      h('label', { for: 'beschreibung' }, art === 'zahlung' ? 'Notiz (optional)' : 'Wofür?'),
      beschreibung,
      art === 'zahlung' ? null : kategorieKnopf,
      art === 'zahlung' ? null : kategorieListe,
      h('label', {}, art === 'zahlung' ? 'Von' : 'Bezahlt von'),
      zahlerChips,
      kontoZahlt,
      h(
        'div',
        { class: 'kopf' },
        h('label', {}, art === 'zahlung' ? 'An' : 'Für wen'),
        art === 'zahlung'
          ? null
          : h(
              'span',
              {},
              h('button', { type: 'button', class: 'link', id: 'fuer-alle', onclick: () => alleOderKeiner(true) }, 'alle'),
              h('button', { type: 'button', class: 'link', id: 'fuer-keiner', onclick: () => alleOderKeiner(false) }, 'keiner'),
            ),
      ),
      fuerChips,
      h(
        'div',
        { class: 'zeile datum-zeit' },
        h('div', {}, h('label', { for: 'datum' }, 'Datum'), datum),
        h('div', { class: 'zeit-feld' }, h('label', { for: 'zeit' }, 'Uhrzeit'), zeit),
      ),
    ),
    fehler,
    zu
      ? null
      : h(
          'div',
          { class: 'unten-fest' },
          speichernKnopf,
          loeschen ? h('div', { class: 'abstand' }, loeschen) : null,
        ),
  );

  chipsZeichnen();
  kategorieZeichnen();
  kursLaden();
  if (!vorhanden) queueMicrotask(() => betrag.focus());
  return { kopf, inhalt: formular };
}
