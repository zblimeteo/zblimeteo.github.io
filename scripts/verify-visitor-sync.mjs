import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mirrorURL, selectSnapshot, readCopy, pendingCountry, submitVisit } from '../db/visitor-sync.ts';
import { sanitize } from './refresh-visitor-totals.mjs';
import { groupVisitorCountries } from '../db/visitor-countries.mjs';

const row = (countryCode, country, visits) => ({ countryCode, country, visits, city: '', latitude: null, longitude: null });
const separate = { total: 19, locations: [
  row('US', 'United States', 8), row('CN', 'China', 4), row('TW', 'Taiwan', 3),
  row('HK', 'Hong Kong SAR China', 2), row('MO', 'Macao', 1), row('', 'Unknown location', 1),
] };
const original = structuredClone(separate);
const grouped = groupVisitorCountries(separate);
assert.deepEqual(grouped, { total: 19, locations: [
  row('CN', 'China', 10), row('US', 'United States', 8), row('', 'Unknown location', 1),
] });
assert.deepEqual(separate, original);
assert.deepEqual(groupVisitorCountries(grouped), grouped);
assert.deepEqual(sanitize(separate), grouped);
assert.deepEqual(sanitize(grouped), grouped);
for (const code of ['HK', 'MO', 'TW']) {
  assert.deepEqual(groupVisitorCountries({ total: 1, locations: [row(code, code, 1)] }),
    { total: 1, locations: [row('CN', 'China', 1)] });
}
assert.deepEqual(groupVisitorCountries({ total: 0, locations: [] }), { total: 0, locations: [] });

const { signal } = new AbortController();
const baseline = JSON.parse(readFileSync(new URL('../public/visitor-snapshot.json', import.meta.url)));
const data = baseline.snapshot;
const earlier = { capturedAt: '2026-12-13T01:47:00Z',
  snapshot: {total:71, locations:[{countryCode:'', country:'Unknown location', visits:71}]} };
assert.ok(data.total >= 77);
assert.equal(sanitize(data).total, data.total);
assert.throws(() => sanitize(earlier.snapshot, data.total));
assert.throws(() => sanitize({ ...data, total:data.total + 1 }));
assert.equal(selectSnapshot(earlier, baseline), baseline);
assert.equal(selectSnapshot(baseline, {...earlier,capturedAt:'2030-01-01'}), baseline);
assert.equal(selectSnapshot(baseline, { ...baseline, snapshot: { ...data, total:999 } }), baseline);
const blocked = async () => new Response('Sorry, you have been blocked', { status:403 });
await assert.rejects(readCopy(mirrorURL, signal, blocked));
const copy = await readCopy(mirrorURL, signal, async (url, opts) => {
  assert.equal(url, mirrorURL);
  assert.equal(opts.headers.accept,'application/vnd.github.raw+json');
  assert.equal(opts.credentials,'omit');
  return Response.json(baseline);
});
assert.deepEqual(copy, baseline);
const id = 'simulated-browser-1234';
const pending = id + ':CN';
assert.equal(pendingCountry('different-browser',pending), '');
assert.equal(pendingCountry(id, id + ':XX'), '');
const lookup = pendingCountry(id, pending) || 'US';
assert.equal(lookup, 'CN');
await assert.rejects(submitVisit('/api/visit',id,lookup,signal,blocked));
await submitVisit('/api/visit', id, lookup, signal, async (_url, opts) => {
  assert.equal(JSON.parse(opts.body).previouslyRegistered, true);
  return Response.json(data);
}, true);
const nextLocations = structuredClone(data.locations);
const existingChina = nextLocations.find(item => item.countryCode === 'CN');
if (existingChina) existingChina.visits++;
else nextLocations.push(row('CN','China',1));
const result = await submitVisit('/api/visit',id,lookup,signal,async (url, opts) => {
  assert.equal(opts.method,'POST');
  assert.ok(opts.headers['Content-Type'].startsWith('text/plain'));
  assert.equal(opts.keepalive,true);
  assert.match(opts.headers.apikey,/^sb_publishable_/);
  const body = await new Request('https://example.invalid' + url, opts).json();
  assert.equal(body.visitorId,id);
  assert.equal(body.previouslyRegistered,false);
  assert.equal('path' in body,false);
  assert.equal(body.countryCode,'CN');
  return Response.json({total:data.total+1,locations:nextLocations});
});
const recorded = { capturedAt: new Date().toISOString(),snapshot:result };
assert.equal(selectSnapshot(baseline, recorded), recorded);
assert.equal(selectSnapshot(recorded, baseline), recorded);
console.log('Visitor sync passed: China grouping, correct totals, blocked API, GitHub copy, stale cache, failed registration and CN retry. No network writes.');
