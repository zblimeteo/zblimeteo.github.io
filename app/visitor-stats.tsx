'use client';

import { useEffect, useMemo, useState } from 'react';
import { geoCentroid, geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import world from '@d3-maps/atlas/world/countries/countries-110m';
import type { VisitorLocation, VisitorSnapshot } from '../db/visitor-stats';
import { readBrowserCountry, knownAutomation } from '../db/visitor-geolocation';
import { readVisitorSnapshot, type SavedVisitorSnapshot } from '../db/visitor-client';
import { groupVisitorCountries } from '../db/visitor-countries.mjs';
import { visitorIdentity } from '../db/visitor-identity';
import { visitorApiKey, mirrorURL, pendingCountry, readCopy, selectSnapshot, submitVisit } from '../db/visitor-sync';
import MapFrame from './map-frame';
import type * as GeoJSON from 'geojson';

type CountryFeature = GeoJSON.Feature<GeoJSON.Geometry, { id?: string; name?: string; name_long?: string }>;
const emptySnapshot: VisitorSnapshot = { total: 0, locations: [] };

function storageGet(key: string) {
  try { const value = window.localStorage.getItem(key); if (value !== null) return value; } catch { /* Try browser alternatives. */ }
  try { const value = window.sessionStorage.getItem(key); if (value !== null) return value; } catch { /* Cookies may still be available. */ }
  try { return document.cookie.split('; ').find(part => part.startsWith(`${key}=`))?.slice(key.length + 1) ?? null; } catch { return null; }
}
function storageSet(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* Continue even with restricted storage. */ }
  try { window.sessionStorage.setItem(key, value); } catch { /* Cookies are an additional fallback. */ }
  if (key === 'zb-visitor-snapshot') return;
  try { document.cookie = `${key}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`; } catch { /* Never interrupt visitor counts. */ }
}

function VisitorWorldMap({ locations }: { locations: VisitorLocation[] }) {
  const { projection, paths, plottedLocations } = useMemo(() => {
    const collection = feature(world as never, (world as never as { objects: { features: never } }).objects.features) as unknown as GeoJSON.FeatureCollection;
    const countries = (collection.features as CountryFeature[]).filter(country => country.properties.id !== 'ATA');
    const visibleCollection: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: countries };
    const mapProjection = geoNaturalEarth1().fitExtent([[18, 18], [942, 462]], visibleCollection);
    const path = geoPath(mapProjection);
    const centers = new Map<string, [number, number]>();
    countries.forEach(country => {
      const center = geoCentroid(country) as [number, number];
      [country.properties?.name, country.properties?.name_long].filter(Boolean).forEach(name => centers.set(name!.toLowerCase(), center));
    });
    const aliases: Record<string, string> = { 'united states': 'united states of america', 'czechia': 'czech republic' };
    const resolved = locations.flatMap(location => {
      const name = location.country.toLowerCase();
      const center = centers.get(name) ?? centers.get(aliases[name]);
      return center ? [{ ...location, center }] : [];
    });
    return { projection: mapProjection, paths: countries.map(country => path(country) ?? ''), plottedLocations: resolved };
  }, [locations]);

  return <MapFrame label="Visitor countries map">
    <rect width="960" height="480" className="visitor-map-water" />
    {paths.map((path, index) => <path key={index} d={path} vectorEffect="non-scaling-stroke" className="visitor-map-land" />)}
    {plottedLocations.map(location => {
      const point = projection(location.center);
      if (!point) return null;
      const [x,y] = point;
      return <g key={location.countryCode} className="visitor-map-marker">
        <circle cx={x} cy={y} r={Math.min(8, 3 + Math.log1p(location.visits) * 1.5)} vectorEffect="non-scaling-stroke" className="visitor-map-dot"><title>{location.country} · {location.visits} {location.visits === 1 ? 'visitor' : 'visitors'}</title></circle>
        <text x={x+10} y={y+4}>{location.visits}</text>
      </g>;
    })}
  </MapFrame>;
}

export default function VisitorStats() {
  const [snapshot, setSnapshot] = useState<VisitorSnapshot>(emptySnapshot);
  const [status, setStatus] = useState<'loading' | 'live' | 'mirror' | 'saved' | 'unavailable'>('loading');
  const [savedAt, setSavedAt] = useState('');
  const [checking, setChecking] = useState(true);
  const [pending, setPending] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let registrationTimer: ReturnType<typeof setTimeout> | undefined;
    let refreshing = false, registering = false, failures = 0;
    let saved: SavedVisitorSnapshot | undefined;
    let source: 'saved' | 'mirror' | 'live' = 'saved';
    const github = location.hostname === 'zblimeteo.github.io';
    const endpoint = github ? 'https://zctizfamgjwmtfzsujlv.supabase.co/functions/v1/visit' : '/api/visit';
    const owner = new URL(location.href).searchParams.get('owner') === '1';
    if (owner) storageSet('zb-owner-visitor-excluded','1');
    const excluded = !github || owner || storageGet('zb-owner-visitor-excluded') === '1'
      || knownAutomation(navigator.userAgent, navigator.webdriver);

    function show(value: unknown, kind: typeof source) {
      if (signal.aborted) return;
      const best = selectSnapshot(saved, value);
      if (!best || best !== value) return;
      if (saved && saved.capturedAt === best.capturedAt && saved.snapshot.total === best.snapshot.total
        && (source === 'live' || (source === 'mirror' && kind === 'saved'))) return;
      // Live responses, saved browser data and both fallback copies share one grouping.
      saved = { ...best, snapshot: groupVisitorCountries(best.snapshot) };
      source = kind;
      if (kind !== 'saved') storageSet('zb-visitor-snapshot', JSON.stringify(saved));
      setSnapshot(saved.snapshot);
      setSavedAt(best.capturedAt);
      setStatus(kind);
    }
    function live(snapshot: VisitorSnapshot) {
      show({ capturedAt: new Date().toISOString(), snapshot }, 'live');
    }
    async function refresh() {
      if (refreshing || signal.aborted) return;
      refreshing = true;
      clearTimeout(refreshTimer);
      setChecking(true);
      source = 'saved';
      // Check the Pages copy immediately. Check the independent mirror on every
      // failed or slow read, even if a previous request had succeeded.
      const local = readCopy('/visitor-snapshot.json', signal).then(v => show(v, 'saved')).catch(() => {});
      let backup: Promise<void> | undefined;
      const fallback = () => {
        if (!github || signal.aborted || backup) return;
        backup = readCopy(mirrorURL, signal).then(v => show(v, 'mirror')).catch(() => {});
      };
      const slow = setTimeout(fallback, 1200);
      try {
        live(await readVisitorSnapshot(endpoint, signal, fetch, undefined, github ? { headers: { apikey: visitorApiKey } } : {}, 1, 7000));
      } catch { fallback(); }
      finally { clearTimeout(slow); }
      await Promise.all([local, backup]);
      if (signal.aborted) return;
      setChecking(false);
      setStatus(saved ? source : 'unavailable');
      refreshing = false;
      refreshTimer = setTimeout(() => { if (!document.hidden) void refresh(); }, saved ? 600000 : 60000);
    }
    async function register() {
      if (excluded || registering || signal.aborted) return;
      registering = true;
      clearTimeout(registrationTimer);
      try {
        const id = await visitorIdentity();
        if (!id || signal.aborted) return;
        const registered = storageGet('zb-visitor-registered-id') === id;
        if (registered && storageGet('zb-visitor-country-status') === 'known') { setPending(false); return; }
        const key = 'zb-visitor-pending-country';
        const country = pendingCountry(id, storageGet(key))
          || await readBrowserCountry(new URL('/cdn-cgi/trace', endpoint).href, signal);
        if (signal.aborted) return;
        if (country) storageSet(key, id + ':' + country);
        const result = await submitVisit(endpoint, id, country, signal, fetch, registered);
        storageSet('zb-visit-recorded-at', String(Date.now()));
        storageSet('zb-visitor-registered-id', id);
        storageSet('zb-visitor-country-status', country ? 'known' : 'unknown');
        if (country) storageSet(key, '');
        if (signal.aborted) return;
        setPending(false);
        live(result);
        if (country) return;
      } catch {
        if (signal.aborted) return;
        setPending(true);
      } finally { registering = false; }
      registrationTimer = setTimeout(() => { if (!document.hidden) void register(); },
        Math.min(300000, 30000 * 2 ** Math.min(4, failures++)));
    }
    try { show(JSON.parse(storageGet('zb-visitor-snapshot') ?? 'null'), 'saved'); } catch { /* Ignore damaged cache. */ }
    const load = () => { void refresh(); void register(); };
    const visible = () => { if (!document.hidden) load(); };
    window.addEventListener('online', load);
    window.addEventListener('pageshow', visible);
    document.addEventListener('visibilitychange', visible);
    load();
    return () => {
      controller.abort();
      clearTimeout(refreshTimer);
      clearTimeout(registrationTimer);
      window.removeEventListener('online', load);
      window.removeEventListener('pageshow', visible);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [reloadKey]);

  const available = status !== 'loading' && status !== 'unavailable';
  const stamp = savedAt && new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC'
  }).format(new Date(savedAt)) + ' UTC';
  const label = status === 'live' ? 'Live count' : status === 'mirror' ? 'Latest snapshot' : 'Saved count';

  return <section className="visitor-section" aria-labelledby="visitor-heading">
    <div className="map-heading visitor-heading"><p className="eyebrow" id="visitor-heading"><span /> Visitors</p><p className="visitor-count" aria-live="polite" title="Unique browser profiles; country is the first successfully recorded network exit."><strong>{available ? snapshot.total.toLocaleString('en-US') : '—'}</strong><span>Recorded visitors</span></p></div>
    <div className="visitor-layout">
      <VisitorWorldMap locations={snapshot.locations} />
      <aside className="visitor-breakdown" aria-label="Visitors by country">
        <p>Countries</p>
        <div className="visitor-country-scroll" tabIndex={0} role="region" aria-label="Country counts">
          {available ? <ul>{snapshot.locations.map(location => <li key={location.countryCode || 'unknown'}><span>{location.country}</span><strong>{location.visits}</strong></li>)}</ul> : <p className="visitor-status">{status === 'loading' ? 'Loading…' : 'Statistics temporarily unavailable'}</p>}
        </div>
      </aside>
    </div>
    <p className="visitor-note">
      <span role="status">{available ? label + ' · ' + stamp : checking ? 'Loading…' : 'Statistics temporarily unavailable'}</span>
      <button className="visitor-retry" type="button" disabled={checking}
        onClick={() => setReloadKey(key => key + 1)}>{checking ? 'Refreshing…' : 'Refresh'}</button>
      {pending ? <span style={{display:'block'}}>Visit pending. This browser will retry automatically.</span> : null}
    </p>
  </section>;
}
