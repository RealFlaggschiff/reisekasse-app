// @ts-check
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { starteEdge } from './edge.js';
import { reiseAnlegen } from './hilfen.js';
import { starteServer } from '../../werkzeuge/server.js';

/** @type {Awaited<ReturnType<typeof starteEdge>>} */
let edge;
/** @type {Awaited<ReturnType<typeof starteServer>>} */
let server;

before(async () => {
  server = await starteServer();
  edge = await starteEdge();
  await edge.seite.oeffne(server.url);
  await reiseAnlegen(edge.seite, 'Rom', ['Anna', 'Ben']);
});
after(async () => {
  await edge?.beenden();
  await server?.schliessen();
});

const MODULE = `const v = await import('./js/verschluesselung.js');
  const { schluesselablageOeffnen } = await import('./js/schluesselablage.js');
  const zufall = (n) => crypto.getRandomValues(new Uint8Array(n));
  const ablage = await schluesselablageOeffnen();`;

test('der Schlüssel bleibt nach dem Neuladen auf dem Gerät, ohne neue Eingabe der Passphrase, und lässt sich nicht auslesen', async () => {
  const { seite } = edge;
  const { salt, datei } = await seite.werte(`(async () => {
    ${MODULE}
    const { metadatei, schluessel } = await v.metadateiAnlegen('vier bunte Käfer wandern', zufall);
    await ablage.ablegen(metadatei.salt, schluessel);
    return { salt: metadatei.salt, datei: await v.verschluesseln('Käse 🍕', 'stand', schluessel, zufall) };
  })()`);
  await seite.neuLaden();
  await seite.warteAufElement('#neue-ausgabe');
  const danach = await seite.werte(`(async () => {
    ${MODULE}
    const schluessel = await ablage.laden(${JSON.stringify(salt)});
    return {
      text: await v.entschluesseln(${JSON.stringify(datei)}, 'stand', schluessel),
      auslesbar: await crypto.subtle.exportKey('raw', schluessel).then(() => true, () => false),
      anderes: (await ablage.laden('anderes Salt')) === undefined,
    };
  })()`);
  assert.deepEqual(danach, { text: 'Käse 🍕', auslesbar: false, anderes: true });
  assert.equal(await seite.text('#reise-titel'), 'Rom', 'die Reisen bleiben unberührt');
  assert.deepEqual(seite.konsolenfehler, []);
});
