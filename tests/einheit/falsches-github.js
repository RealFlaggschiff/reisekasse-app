// @ts-check
/**
 * Nachgebautes GitHub für die Tests: beantwortet die Contents-API aus dem Arbeitsspeicher, nichts geht ins Internet.
 * Verhalten nach https://docs.github.com/en/rest/repos/contents
 */
import { createHash } from 'node:crypto';

export const ZUGANG = { eigentuemer: 'beispiel', repo: 'reisekasse-daten', token: 'erfundenes-token' };

/** SHA eines Git-Blobs, wie GitHub sie liefert: gleicher Inhalt, gleiche SHA. @param {string} inhalt */
const blobSha = (inhalt) => createHash('sha1').update(`blob ${Buffer.byteLength(inhalt)}\0${inhalt}`).digest('hex');

export function falschesGithub() {
  /** @type {Map<string, string>} */
  const dateien = new Map();
  /** @type {{ methode: string, url: string, init: RequestInit }[]} */
  const anfragen = [];
  const github = {
    dateien,
    anfragen,
    privat: true,
    /** Gültiges Token; ändern heißt: Das alte ist abgelaufen. */
    token: ZUGANG.token,
    /** @type {((methode: string, pfad: string) => Response | Error | void | Promise<Response | Error | void>) | null} Greift vor jeder Antwort ein. */
    stoerung: null,
    /** @param {string} methode @param {RegExp} [pfad] */
    anzahl: (methode, pfad = /./) => anfragen.filter((a) => a.methode === methode && pfad.test(a.url)).length,
    /** @param {string} url @param {RequestInit} init @returns {Promise<Response>} */
    async abrufen(url, init) {
      const methode = init.method ?? 'GET';
      anfragen.push({ methode, url, init });
      const u = new URL(url);
      if (u.origin !== 'https://api.github.com') throw new Error(`Fremde Adresse: ${url}`);
      const basis = `/repos/${ZUGANG.eigentuemer}/${ZUGANG.repo}`;
      const eingriff = await github.stoerung?.(methode, u.pathname);
      if (eingriff instanceof Error) throw eingriff;
      if (eingriff) return eingriff;
      if (new Headers(init.headers).get('Authorization') !== `Bearer ${github.token}`) return json(401, { message: 'Bad credentials' });
      if (u.pathname === basis) return json(200, { private: github.privat });
      if (!u.pathname.startsWith(`${basis}/contents`)) return json(404, { message: 'Not Found' });
      const pfad = u.pathname.slice(`${basis}/contents`.length).replace(/^\//, '');
      const da = dateien.get(pfad);
      if (methode === 'PUT') {
        const { message, content, sha } = JSON.parse(String(init.body));
        if (!message || typeof content !== 'string') return json(422, { message: 'Invalid request.' });
        if (da !== undefined && sha === undefined) return json(422, { message: 'Invalid request.\n\n"sha" wasn\'t supplied.' });
        if (sha !== undefined && (da === undefined || sha !== blobSha(da))) return json(409, { message: `${pfad} does not match ${sha}` });
        const inhalt = Buffer.from(content, 'base64').toString();
        dateien.set(pfad, inhalt);
        return json(da === undefined ? 201 : 200, { content: { sha: blobSha(inhalt) }, commit: { sha: 'c' } });
      }
      if (pfad === '') {
        if (dateien.size === 0) return json(404, { message: 'This repository is empty.' });
        return json(200, [...dateien].map(([name, inhalt]) => ({ type: 'file', name, path: name, sha: blobSha(inhalt), size: inhalt.length })));
      }
      if (da === undefined) return json(404, { message: 'Not Found' });
      if (new Headers(init.headers).get('Accept') !== 'application/vnd.github.raw+json') throw new Error('Nur raw liest Dateien über 1 MB');
      return new Response(da, { status: 200 });
    },
  };
  return github;
}

/** @param {number} status @param {unknown} inhalt @param {Record<string, string>} [kopf] */
export function json(status, inhalt, kopf = {}) {
  return new Response(JSON.stringify(inhalt), { status, headers: { 'Content-Type': 'application/json', ...kopf } });
}
