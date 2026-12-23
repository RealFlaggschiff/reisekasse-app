// @ts-check
/**
 * Steuert das vorhandene Microsoft Edge unsichtbar (headless) über das DevTools-Protokoll.
 * Ersetzt ein Testpaket wie Playwright, damit am Rechner nichts installiert werden muss.
 * Das Edge-Profil liegt nur in `.testlauf` im Projekt und wird danach gelöscht.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nurFehlendeDatei } from '../../werkzeuge/server.js';
import { setTimeout as pause } from 'node:timers/promises';

const PROJEKT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const TESTLAUF = join(PROJEKT, '.testlauf');

/** Bildschirm eines üblichen Handys (Breite und Höhe in CSS-Pixeln). */
export const HANDY = { breite: 390, hoehe: 844, pixeldichte: 3 };

function edgePfad() {
  const kandidaten = [
    process.env.REISEKASSE_EDGE,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const pfad of kandidaten) if (pfad && existsSync(pfad)) return pfad;
  throw new Error('Microsoft Edge wurde nicht gefunden. Pfad über REISEKASSE_EDGE angeben.');
}

/**
 * Verbindung zum DevTools-Protokoll des Browsers.
 */
class Protokoll {
  /** @param {WebSocket} ws */
  constructor(ws) {
    this.ws = ws;
    this.naechsteId = 1;
    /** @type {Map<number, { fertig: (wert: any) => void, fehler: (f: Error) => void, methode: string }>} */
    this.offen = new Map();
    /** @type {Set<(nachricht: { method: string, params: any, sessionId?: string }) => void>} */
    this.zuhoerer = new Set();
    ws.addEventListener('message', (ereignis) => {
      const nachricht = JSON.parse(String(ereignis.data));
      if (nachricht.id !== undefined) {
        const wartend = this.offen.get(nachricht.id);
        if (!wartend) return;
        this.offen.delete(nachricht.id);
        if (nachricht.error) wartend.fehler(new Error(`${wartend.methode}: ${nachricht.error.message}`));
        else wartend.fertig(nachricht.result);
      } else {
        for (const z of this.zuhoerer) z(nachricht);
      }
    });
  }

  /**
   * @param {string} methode
   * @param {object} [parameter]
   * @param {string} [sitzung]
   * @returns {Promise<any>}
   */
  sende(methode, parameter = {}, sitzung) {
    const id = this.naechsteId++;
    return new Promise((fertig, fehler) => {
      this.offen.set(id, { fertig, fehler, methode });
      this.ws.send(JSON.stringify({ id, method: methode, params: parameter, sessionId: sitzung }));
    });
  }
}

/**
 * Eine Seite (ein Tab) im unsichtbaren Edge.
 */
export class Seite {
  /**
   * @param {Protokoll} protokoll
   * @param {string} sitzung
   */
  constructor(protokoll, sitzung) {
    this.protokoll = protokoll;
    this.sitzung = sitzung;
    /** Fehler aus der Browser-Konsole und nicht abgefangene Ausnahmen. @type {string[]} */
    this.konsolenfehler = [];
    /** Adressen der Anfragen an die Kurs-API, wenn `kurseErsetzen` läuft. @type {string[]} */
    this.kursAnfragen = [];
    protokoll.zuhoerer.add((n) => {
      if (n.sessionId !== sitzung) return;
      if (n.method === 'Runtime.exceptionThrown') {
        const d = n.params.exceptionDetails;
        this.konsolenfehler.push(d.exception?.description ?? d.text);
      } else if (n.method === 'Runtime.consoleAPICalled' && n.params.type === 'error') {
        this.konsolenfehler.push(n.params.args.map((/** @type {any} */ a) => a.value ?? a.description).join(' '));
      } else if (n.method === 'Log.entryAdded' && n.params.entry.level === 'error') {
        this.konsolenfehler.push(n.params.entry.text);
      }
    });
  }

  /**
   * @param {string} methode
   * @param {object} [parameter]
   */
  sende(methode, parameter) {
    return this.protokoll.sende(methode, parameter, this.sitzung);
  }

  /**
   * Lädt eine Adresse und wartet, bis die Seite fertig geladen ist.
   * @param {string} url
   */
  async oeffne(url) {
    const geladen = this.warteAufEreignis('Page.loadEventFired');
    await this.sende('Page.navigate', { url });
    await geladen;
  }

  /** Lädt die Seite neu und wartet auf das Ende. */
  async neuLaden() {
    const geladen = this.warteAufEreignis('Page.loadEventFired');
    await this.sende('Page.reload', { ignoreCache: false });
    await geladen;
  }

  /**
   * @param {string} methode
   * @param {number} [ms]
   */
  warteAufEreignis(methode, ms = 15000) {
    return new Promise((fertig, fehler) => {
      const uhr = setTimeout(() => {
        this.protokoll.zuhoerer.delete(z);
        fehler(new Error(`Zeitüberschreitung beim Warten auf ${methode}`));
      }, ms);
      /** @param {{ method: string, sessionId?: string, params: any }} n */
      const z = (n) => {
        if (n.sessionId === this.sitzung && n.method === methode) {
          clearTimeout(uhr);
          this.protokoll.zuhoerer.delete(z);
          fertig(n.params);
        }
      };
      this.protokoll.zuhoerer.add(z);
    });
  }

  /**
   * Wertet einen Ausdruck in der Seite aus und gibt das Ergebnis als Wert zurück.
   * @param {string} ausdruck
   * @returns {Promise<any>}
   */
  async werte(ausdruck) {
    const antwort = await this.sende('Runtime.evaluate', {
      expression: ausdruck,
      awaitPromise: true,
      returnByValue: true,
    });
    if (antwort.exceptionDetails) {
      throw new Error(antwort.exceptionDetails.exception?.description ?? antwort.exceptionDetails.text);
    }
    return antwort.result.value;
  }

  /**
   * Wartet, bis der Ausdruck wahr ist.
   * @param {string} ausdruck
   * @param {number} [ms]
   */
  async warte(ausdruck, ms = 5000) {
    const ende = Date.now() + ms;
    let letzterFehler = '';
    for (;;) {
      try {
        if (await this.werte(ausdruck)) return;
      } catch (fehler) {
        // Während die Seite neu lädt, schlägt die Auswertung fehl; dann weiter warten.
        letzterFehler = String(fehler);
      }
      if (Date.now() > ende) throw new Error(`Zeitüberschreitung beim Warten auf: ${ausdruck} ${letzterFehler}`);
      await pause(50);
    }
  }

  /**
   * Wartet, bis ein Element sichtbar ist.
   * @param {string} selektor
   */
  warteAufElement(selektor) {
    return this.warte(`(() => { const e = document.querySelector(${JSON.stringify(selektor)}); return !!e && e.getClientRects().length > 0; })()`);
  }

  /**
   * Tippt auf ein Element (Klick über das Protokoll an der Stelle des Elements, wie ein Finger).
   * @param {string} selektor
   */
  async tippe(selektor) {
    await this.warteAufElement(selektor);
    const punkt = await this.werte(`(() => {
      const e = document.querySelector(${JSON.stringify(selektor)});
      e.scrollIntoView({ block: 'center' });
      const r = e.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await this.sende('Input.dispatchMouseEvent', { type, x: punkt.x, y: punkt.y, button: 'left', clickCount: 1 });
    }
  }

  /**
   * Ersetzt das Internet für die Kurs-API: Jede Anfrage an api.frankfurter.dev beantwortet `antwort`,
   * nichts geht wirklich hinaus. Die CSP der Seite prüft der Browser vorher trotzdem.
   * @param {(url: string) => { status: number, json: unknown } | Promise<{ status: number, json: unknown }>} antwort
   *   Darf ein Promise liefern, um einen langsamen Dienst nachzustellen.
   */
  async kurseErsetzen(antwort) {
    this.protokoll.zuhoerer.add((n) => {
      if (n.sessionId !== this.sitzung || n.method !== 'Fetch.requestPaused') return;
      const { requestId, request } = n.params;
      this.kursAnfragen.push(request.url);
      Promise.resolve(antwort(request.url))
        .then((a) =>
          this.sende('Fetch.fulfillRequest', {
            requestId,
            responseCode: a.status,
            responseHeaders: [
              { name: 'Content-Type', value: 'application/json' },
              { name: 'Access-Control-Allow-Origin', value: '*' },
            ],
            body: Buffer.from(JSON.stringify(a.json)).toString('base64'),
          }),
        )
        .catch((/** @type {Error} */ fehler) => this.konsolenfehler.push(`Kursantwort nicht gesendet: ${fehler.message}`));
    });
    await this.sende('Fetch.enable', { patterns: [{ urlPattern: 'https://api.frankfurter.dev/*' }] });
  }

  /**
   * Ersetzt das Internet für den Abgleich: Jede Anfrage an api.github.com beantwortet das nachgebaute GitHub.
   * @param {(url: string, init: RequestInit) => Promise<Response>} abrufen
   */
  async githubErsetzen(abrufen) {
    this.protokoll.zuhoerer.add((n) => {
      if (n.sessionId !== this.sitzung || n.method !== 'Fetch.requestPaused') return;
      const { requestId, request } = n.params;
      const kopf = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, PUT', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' };
      const antwort =
        request.method === 'OPTIONS' ? Promise.resolve(new Response(null, { status: 204 })) : abrufen(request.url, { method: request.method, headers: request.headers, body: request.postData });
      antwort
        .then(async (a) =>
          this.sende('Fetch.fulfillRequest', {
            requestId,
            responseCode: a.status,
            responseHeaders: Object.entries({ ...Object.fromEntries(a.headers), ...kopf }).map(([name, value]) => ({ name, value })),
            body: Buffer.from(await a.arrayBuffer()).toString('base64'),
          }),
        )
        .catch((/** @type {Error} */ fehler) => this.konsolenfehler.push(`GitHub-Antwort nicht gesendet: ${fehler.message}`));
    });
    await this.sende('Fetch.enable', { patterns: [{ urlPattern: 'https://api.github.com/*' }] });
  }

  /**
   * Wählt in einer Auswahlliste einen Wert, als hätte man ihn ausgesucht.
   * @param {string} selektor
   * @param {string} wert
   */
  async waehle(selektor, wert) {
    await this.warteAufElement(selektor);
    await this.werte(`(() => {
      const e = document.querySelector(${JSON.stringify(selektor)});
      e.value = ${JSON.stringify(wert)};
      e.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
  }

  /**
   * Füllt ein Eingabefeld mit Text, als hätte man ihn getippt.
   * @param {string} selektor
   * @param {string} text
   */
  async fuelle(selektor, text) {
    await this.warteAufElement(selektor);
    await this.werte(`(() => {
      const e = document.querySelector(${JSON.stringify(selektor)});
      e.focus();
      e.value = '';
    })()`);
    await this.sende('Input.insertText', { text });
    await this.werte(`document.querySelector(${JSON.stringify(selektor)}).dispatchEvent(new Event('change', { bubbles: true }))`);
  }

  /**
   * Sichtbarer Text eines Elements; geschützte Leerzeichen werden zu normalen.
   * @param {string} selektor
   * @returns {Promise<string>}
   */
  async text(selektor) {
    await this.warteAufElement(selektor);
    return this.werte(`document.querySelector(${JSON.stringify(selektor)}).innerText.replace(/[\\u00a0\\u202f]/g, ' ')`);
  }

  /**
   * Wartet, bis ein Element genau diesen sichtbaren Text hat, z. B. nach dem Wechsel der Ansicht.
   * @param {string} selektor
   * @param {string} text
   */
  warteAufText(selektor, text) {
    return this.warte(`document.querySelector(${JSON.stringify(selektor)})?.innerText.replace(/[\\u00a0\\u202f]/g, ' ') === ${JSON.stringify(text)}`);
  }

  /**
   * Texte aller passenden Elemente.
   * @param {string} selektor
   * @returns {Promise<string[]>}
   */
  texte(selektor) {
    return this.werte(`[...document.querySelectorAll(${JSON.stringify(selektor)})].map((e) => e.innerText)`);
  }
}

/**
 * Startet ein unsichtbares Edge mit frischem Profil und öffnet eine Seite in Handy-Größe.
 * @returns {Promise<{ seite: Seite, beenden: () => Promise<void> }>}
 */
export async function starteEdge() {
  await mkdir(TESTLAUF, { recursive: true });
  const profil = join(TESTLAUF, `edge-${process.pid}-${Date.now()}`);
  const prozess = spawn(
    edgePfad(),
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profil}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-component-update',
      // Kein Test erreicht je das Internet, auch nicht über den Proxy der Firma.
      '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost',
      '--disable-features=msEdgeSidebarV2,msShoppingTrigger,EdgeCollections',
      'about:blank',
    ],
    { stdio: 'ignore', windowsHide: true },
  );

  let port = 0;
  const ende = Date.now() + 20000;
  while (!port) {
    const inhalt = (await readFile(join(profil, 'DevToolsActivePort'), 'utf8').catch(nurFehlendeDatei)) ?? '';
    port = Number(inhalt.split('\n')[0]);
    if (!port) {
      if (Date.now() > ende || prozess.exitCode !== null) {
        prozess.kill();
        throw new Error('Edge ist nicht gestartet oder erlaubt keine Fernsteuerung (Richtlinie RemoteDebuggingAllowed?).');
      }
      await pause(100);
    }
  }

  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((fertig, fehler) => {
    ws.addEventListener('open', () => fertig(undefined), { once: true });
    ws.addEventListener('error', () => fehler(new Error('Keine Verbindung zu Edge.')), { once: true });
  });
  const protokoll = new Protokoll(ws);
  const { targetId } = await protokoll.sende('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await protokoll.sende('Target.attachToTarget', { targetId, flatten: true });
  const seite = new Seite(protokoll, sessionId);
  await seite.sende('Page.enable');
  await seite.sende('Runtime.enable');
  await seite.sende('Log.enable');
  await seite.sende('Emulation.setDeviceMetricsOverride', {
    width: HANDY.breite,
    height: HANDY.hoehe,
    deviceScaleFactor: HANDY.pixeldichte,
    mobile: true,
  });
  await seite.sende('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

  return {
    seite,
    beenden: async () => {
      if (prozess.exitCode === null) await protokoll.sende('Browser.close');
      ws.close();
      for (let i = 0; i < 50 && prozess.exitCode === null; i++) await pause(100);
      if (prozess.exitCode === null) prozess.kill();
      // Edge gibt Dateien des Profils manchmal erst kurz nach dem Beenden frei.
      await rm(profil, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    },
  };
}
