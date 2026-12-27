// @ts-check
/**
 * Ansicht „Saldo“: wer vorne und wer hinten liegt, und wie mit möglichst wenigen Überweisungen ausgeglichen wird.
 */
import { abrechnungsText } from '../abrechnung.js';
import { betragAnzeigen } from '../geld.js';
import { abschliessenBereich, abschlussKarte, aufzaehlung, ausfuehren, betragFehltHinweis } from './bausteine.js';
import { KONTO_NAME } from '../kasse.js';
import { h } from './dom.js';
import { reiseKopf } from './kopf.js';
import { mailAdresse, teilen } from './teilen.js';

/** Reisen, in denen der Ausgleich über das gemeinsame Konto gewählt ist. Nur bis zum nächsten Start der App. @type {Set<string>} */
const ueberKonto = new Set();

/** Zeigt unter mehreren Auswahlknöpfen den angetippten als gewählt. @param {MouseEvent} e */
function wahlZeigen(e) {
  const gewaehlt = /** @type {HTMLButtonElement} */ (e.currentTarget);
  for (const knopf of gewaehlt.parentElement?.children ?? []) knopf.setAttribute('aria-pressed', String(knopf === gewaehlt));
}

/**
 * @param {import('./app.js').Kontext} kontext
 * @returns {import('./app.js').Seite}
 */
export function saldoAnsicht(kontext) {
  const { kasse } = kontext;
  const reise = kasse.aktiveReise();
  if (!reise) return { inhalt: h('div') };
  const code = reise.basiswaehrung;
  const { salden, ueberweisungen } = kasse.abrechnung(reise.id);
  const ich = kasse.ichBin(reise.id);
  const kontoAusgleich = kasse.kontoAusgleich(reise.id);
  const mitKonto = () => kontoAusgleich !== null && ueberKonto.has(reise.id);
  const name = (/** @type {string | null} */ id) => (id === null ? KONTO_NAME : (kasse.personen.get(id)?.name ?? '?'));
  const fehler = h('p', { class: 'fehler', role: 'alert' });

  const saldenListe = h(
    'ul',
    { class: 'liste', id: 'salden' },
    [...salden].map(([id, saldo]) =>
      h(
        'li',
        { class: 'zeile-saldo' },
        h(
          'button',
          { type: 'button', class: 'zeilenknopf mehr', 'aria-label': `Saldo von ${name(id)} nachvollziehen`, onclick: () => kontext.gehe(`person/${id}`) },
          h('span', {}, name(id), id === ich?.id ? h('span', { class: 'leise' }, ' (du)') : null),
          h('span', { class: `betrag-spalte ${saldo > 0 ? 'plus' : saldo < 0 ? 'minus' : ''}` }, `${saldo > 0 ? '+' : ''}${betragAnzeigen(saldo, code)}`),
        ),
      ),
    ),
  );

  /**
   * Knopf, der erst nachfragt und dann die Zahlung erfasst.
   * @param {import('../berechnung.js').KontoUeberweisung} u
   * @param {string} text
   * @param {string} klasse
   */
  const erfassenKnopf = (u, text, klasse) => {
    let bestaetigen = false;
    return h(
      'button',
      {
        type: 'button',
        class: `link ${klasse}`,
        onclick: (/** @type {MouseEvent} */ e) => {
          const knopf = /** @type {HTMLButtonElement} */ (e.currentTarget);
          if (!bestaetigen) {
            bestaetigen = true;
            knopf.dataset.bleibt = '';
            knopf.textContent = u.von === null ? 'Vom gemeinsamen Konto überwiesen? Ja, erfassen' : `Hat ${name(u.von)} überwiesen? Ja, erfassen`;
            return;
          }
          void ausfuehren(fehler, async () => {
            await kasse.ausgleichErfassen(reise.id, u, kontext.jetzt(), kontoAusgleich?.inhaber);
            const von = u.von === null ? 'vom gemeinsamen Konto' : `von ${name(u.von)}`;
            const an = u.an === null ? 'an das gemeinsame Konto' : `an ${name(u.an)}`;
            kontext.melde(`Zahlung ${von} ${an} erfasst.`);
            kontext.neuZeichnen();
          });
        },
      },
      text,
    );
  };

  /**
   * @param {import('../berechnung.js').KontoUeberweisung} u
   * @param {string} [erklaerung]
   * @param {HTMLElement | null} [zusatz]
   */
  const ueberweisungsKarte = (u, erklaerung = '', zusatz = null) =>
    h(
      'div',
      { class: 'karte ueberweisung' },
      h('div', { class: 'kopf' }, h('span', {}, `${name(u.von)} → ${name(u.an)}`), h('strong', {}, betragAnzeigen(u.betrag, code))),
      erklaerung === '' ? null : h('p', { class: 'leise erklaerung' }, erklaerung),
      reise.abgeschlossen ? null : erfassenKnopf(u, 'Als bezahlt erfassen', 'bezahlt'),
      zusatz,
    );

  /**
   * Was unter den Inhabern offen bleibt. Vom gemeinsamen Konto braucht es bei zweien das Doppelte: Die Hälfte gehört dem Empfänger schon.
   * @param {import('../berechnung.js').Ueberweisung} u
   */
  const innenKarte = (u) => {
    if (kontoAusgleich?.inhaber.length !== 2) return ueberweisungsKarte(u, 'Bleibt unter euch offen');
    const vomKonto = { von: null, an: u.an, betrag: 2 * u.betrag };
    return ueberweisungsKarte(
      u,
      'Bleibt zwischen euch beiden offen',
      h(
        'div',
        { class: 'innen' },
        h('p', { class: 'leise' }, `Oder ${betragAnzeigen(vomKonto.betrag, code)} vom gemeinsamen Konto, denn die Hälfte davon gehört ${name(u.an)} schon.`),
        reise.abgeschlossen ? null : erfassenKnopf(vomKonto, 'Vom Konto bezahlt erfassen', 'vom-konto'),
      ),
    );
  };

  const wegWahl =
    kontoAusgleich === null
      ? null
      : h(
          'div',
          { class: 'chips', id: 'ausgleich-weg', role: 'group', 'aria-label': 'Wie ausgleichen?' },
          [false, true].map((wert) =>
            h(
              'button',
              {
                type: 'button',
                class: 'chip',
                'aria-pressed': String(wert === mitKonto()),
                onclick: (/** @type {MouseEvent} */ e) => {
                  if (wert) ueberKonto.add(reise.id);
                  else ueberKonto.delete(reise.id);
                  wahlZeigen(e);
                  ausgleichZeichnen();
                  mailZeichnen();
                },
              },
              wert ? KONTO_NAME : 'Einzeln',
            ),
          ),
        );

  const fuerInhaber = `Für ${aufzaehlung((kontoAusgleich?.inhaber ?? []).map(name))} zusammen`;
  const anzahlText = h('span', { class: 'leise', id: 'ausgleich-anzahl' });
  const vorschlaege = h('div', {});

  /** Zeichnet nur die Vorschläge, damit beim Umschalten Scrollstelle und die Wahl beim Teilen bleiben. */
  function ausgleichZeichnen() {
    const nachAussen = kontoAusgleich && mitKonto() ? kontoAusgleich.ueberweisungen : ueberweisungen;
    const innen = kontoAusgleich && mitKonto() ? kontoAusgleich.innen : [];
    const anzahl = nachAussen.length + innen.length;
    fehler.textContent = '';
    anzahlText.textContent = anzahl === 0 ? '' : ` (${anzahl} ${anzahl === 1 ? 'Überweisung' : 'Überweisungen'})`;
    vorschlaege.replaceChildren(
      anzahl === 0
        ? h('p', { class: 'karte', id: 'quitt' }, 'Alle sind quitt.')
        : h(
            'div',
            { id: 'ueberweisungen' },
            nachAussen.map((u) => ueberweisungsKarte(u, u.von === null || u.an === null ? fuerInhaber : '')),
            innen.map(innenKarte),
          ),
    );
  }
  ausgleichZeichnen();

  const status = h('p', { class: 'leise', role: 'status', id: 'teilen-status' });
  /** @type {import('../abrechnung.js').Umfang} */
  let umfang = 'kurz';
  /** @type {[import('../abrechnung.js').Umfang, string][]} */
  const umfaenge = [
    ['kurz', 'Kurz'],
    ['ausfuehrlich', 'Mit allen Ausgaben'],
  ];
  const titel = `Reisekasse: ${reise.name}`;
  const text = () => abrechnungsText(kasse, reise.id, umfang, mitKonto());
  const perMail = h('a', { class: 'knopf', id: 'per-mail' }, 'Per Mail');
  function mailZeichnen() {
    perMail.href = mailAdresse(titel, text());
  }
  mailZeichnen();
  const umfangWahl = h(
    'div',
    { class: 'chips', id: 'teilen-umfang', role: 'group', 'aria-label': 'Was teilen?' },
    umfaenge.map(([wert, text]) =>
      h(
        'button',
        {
          type: 'button',
          class: 'chip',
          'aria-pressed': String(wert === umfang),
          onclick: (/** @type {MouseEvent} */ e) => {
            umfang = wert;
            mailZeichnen();
            wahlZeigen(e);
          },
        },
        text,
      ),
    ),
  );
  const fuss = h(
    'button',
    {
      type: 'button',
      class: 'haupt',
      id: 'teilen',
      onclick: () =>
        ausfuehren(fehler, async () => {
          status.textContent = '';
          const ergebnis = await teilen(titel, text());
          if (ergebnis === 'kopiert') status.textContent = 'Abrechnung kopiert. Jetzt in WhatsApp oder Mail einfügen.';
        }),
    },
    'Abrechnung teilen',
  );

  const inhalt = h(
    'div',
    { class: 'inhalt' },
    h('h1', {}, 'Saldo'),
    reise.abgeschlossen ? abschlussKarte(kontext, reise) : null,
    betragFehltHinweis(kasse.ausgabenOhneBetrag(reise.id), ' Die Salden ändern sich, sobald er nachgetragen ist.'),
    h('p', { class: 'leise' }, 'Plus: bekommt Geld zurück. Minus: muss noch zahlen. Antippen zeigt, wie der Saldo zustande kommt.'),
    saldenListe,
    h('h2', {}, 'So wird ausgeglichen', anzahlText),
    wegWahl,
    vorschlaege,
    fehler,
    h('p', { class: 'leise' }, `Alle Beträge in ${code}, der Basiswährung der Reise.`),
    reise.abgeschlossen ? null : abschliessenBereich(kontext, reise),
    h('h2', {}, 'Abrechnung teilen'),
    h('p', { class: 'leise' }, 'Kurz: Salden und Überweisungen. Mit allen Ausgaben: zusätzlich je Person, was sie bezahlt und verbraucht hat.'),
    umfangWahl,
    h('p', { class: 'leise' }, 'Beim Teilen verlässt die Abrechnung das Gerät unverschlüsselt, zum Beispiel über WhatsApp oder Mail.'),
    perMail,
    status,
  );
  return { kopf: reiseKopf(kontext, reise), inhalt, fuss };
}
