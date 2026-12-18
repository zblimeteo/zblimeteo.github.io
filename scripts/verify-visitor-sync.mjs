import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mirrorURL, selectSnapshot, readCopy, pendingCountry, submitVisit } from '../db/visitor-sync.ts';
import { sanitize } from './refresh-visitor-totals.mjs';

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
const cn = {countryCode:'CN',country:'China',visits:1};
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
  return Response.json({total:data.total+1,locations:[...data.locations,cn]});
});
const recorded = { capturedAt: new Date().toISOString(),snapshot:result };
assert.equal(selectSnapshot(baseline, recorded), recorded);
assert.equal(selectSnapshot(recorded, baseline), recorded);
console.log('Visitor sync passed: blocked API, GitHub copy, stale cache, failed registration and CN retry. No network writes.');
