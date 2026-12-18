import { visitorRequest } from './visitor-request.ts';
import { validSavedSnapshot, validSnapshot, type SavedVisitorSnapshot } from './visitor-client.ts';
import { validCountry } from './visitor-geolocation.ts';

// Browser-only project key. Direct table reads and RPC calls are denied to anon.
export const visitorApiKey = 'sb_publishable_5yPfr_2aUTLzi_QJQJNTRg_n4CSZ70Q';
export const mirrorURL = 'https://api.github.com/repos/zblimeteo/zblimeteo.github.io/contents/visitor-snapshot.json?ref=visitor-data';

export function selectSnapshot(current: SavedVisitorSnapshot | undefined, next: unknown) {
  if (!validSavedSnapshot(next)) return current;
  if (!current || next.snapshot.total > current.snapshot.total) return next;
  if (next.snapshot.total < current.snapshot.total) return current;
  const unknown = (s: SavedVisitorSnapshot) => s.snapshot.locations
    .reduce((n, row) => n + (row.countryCode ? 0 : row.visits), 0);
  // A retry may fill an unknown country without changing the total.
  if (unknown(next) !== unknown(current)) return unknown(next) < unknown(current) ? next : current;
  return Date.parse(next.capturedAt) >= Date.parse(current.capturedAt) ? next : current;
}

export async function readCopy(url: string, signal: AbortSignal, fetcher = fetch) {
  return visitorRequest(url, signal, 6500, async response => {
    if (!response.ok) throw new Error('Copy unavailable');
    const value: unknown = await response.json();
    if (!validSavedSnapshot(value)) throw new Error('Invalid visitor copy');
    return value;
  }, fetcher, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
    headers: { accept: url === mirrorURL ? 'application/vnd.github.raw+json' : 'application/json' } });
}

export function pendingCountry(key: string, saved: string | null) {
  if (!saved || !saved.startsWith(key + ':')) return '';
  return validCountry(saved.slice(key.length + 1));
}

// Only a successful and validated response confirms registration.
export async function submitVisit(endpoint: string, id: string, country: string,
  signal: AbortSignal, fetcher = fetch, previouslyRegistered = false) {
  return visitorRequest(endpoint, signal, 10000, async response => {
    if (!response.ok) throw new Error('Registration unavailable');
    const data: unknown = await response.json();
    if (!validSnapshot(data) || !data.total) throw new Error('Invalid registration response');
    return data;
  }, fetcher, { method: 'POST', credentials: 'omit', mode: 'cors', keepalive: true, referrerPolicy: 'no-referrer',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8', apikey: visitorApiKey },
    body: JSON.stringify({ visitorId: id, previouslyRegistered, countryCode: country, countrySource: 'site_edge_trace' }) });
}
