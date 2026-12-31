// Publish only the same country totals the public widget displays. The separate
// branch keeps the Pages source and deployment history free of automated edits.
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { groupVisitorCountries } from '../db/visitor-countries.mjs';

export function sanitize(data, floor = 0) {
  assert(Number.isSafeInteger(data.total) && data.total >= floor);
  assert(Array.isArray(data.locations) && data.locations.length <= 300);
  const seen = new Set();
  const locations = data.locations.map(({ countryCode, country, visits }) => {
    assert(typeof countryCode === 'string' && /^([A-Z]{2})?$/.test(countryCode) && !seen.has(countryCode));
    assert(typeof country === 'string' && country.length > 0 && country.length <= 90);
    assert(Number.isSafeInteger(visits) && visits > 0);
    seen.add(countryCode);
    return { countryCode, country, city: '', latitude: null, longitude: null, visits };
  });
  assert.equal(locations.reduce((s, row) => s + row.visits, 0), data.total);
  return groupVisitorCountries({ total: data.total, locations });
}

async function refresh() {
  const url = 'https://zctizfamgjwmtfzsujlv.supabase.co/functions/v1/visit';
  const response = await fetch(url, { signal: AbortSignal.timeout(20000), redirect: 'error',
    headers: { apikey: 'sb_publishable_5yPfr_2aUTLzi_QJQJNTRg_n4CSZ70Q', Origin: 'https://zblimeteo.github.io', Accept: 'application/json' } });
  assert(response.ok && response.headers.get('content-type')?.includes('application/json'),
    'Aggregate unavailable (HTTP ' + response.status + '). Leaving previous totals intact.');
  const data = await response.json();
  const branch = 'visitor-data';
  const path = 'repos/zblimeteo/zblimeteo.github.io/';
  const gh = (endpoint, body) => JSON.parse(execFileSync('gh', ['api', path + endpoint,
    ...(body ? ['--method', body.ref ? 'POST' : 'PUT', '--input', '-'] : [])],
    { input: body ? JSON.stringify(body) : undefined, encoding: 'utf8' }));
  const file = 'contents/visitor-snapshot.json';
  const snapshot = sanitize(data, 77);
  const refs = gh('git/matching-refs/heads/' + branch);
  if (!refs.some(x => x.ref === 'refs/heads/' + branch)) {
    gh('git/refs', { ref: 'refs/heads/' + branch, sha: process.env.GITHUB_SHA });
  }
  const current = gh(file + '?ref=' + branch);
  const previous = JSON.parse(Buffer.from(current.content, 'base64').toString());
  assert(snapshot.total >= previous.snapshot.total);
  console.log('Verified visitors:', snapshot.total, 'CN:',
    snapshot.locations.find(row => row.countryCode === 'CN')?.visits ?? 0);
  if (JSON.stringify(snapshot) === JSON.stringify(previous.snapshot)
      && Date.now() - Date.parse(previous.capturedAt) < 86400000) return;
  const payload = { capturedAt: new Date().toISOString(), snapshot };
  gh(file, { branch, sha: current.sha, message: 'Refresh public visitor country totals',
    content: Buffer.from(JSON.stringify(payload, null, 2) + '\n').toString('base64') });
}
if (process.env.GITHUB_ACTIONS === 'true' && process.argv[1]?.endsWith('refresh-visitor-totals.mjs')) await refresh();
