import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { cleanPlace, cleanWeather, readWeatherBatch } from './weather.js';

// Fixed city centers, not weather presets. Each station receives an actual
// Open-Meteo reading, or an explicit unavailable state.
export const stations = [
  ['Tokyo', 'Tokyo', 'Japan', 35.6762, 139.6503, 'Asia/Tokyo'],
  ['London', 'England', 'United Kingdom', 51.5072, -0.1276, 'Europe/London'],
  ['New York', 'New York', 'United States', 40.7128, -74.006, 'America/New_York'],
  ['Reykjavík', 'Capital Region', 'Iceland', 64.1466, -21.9426, 'Atlantic/Reykjavik'],
  ['Cape Town', 'Western Cape', 'South Africa', -33.9249, 18.4241, 'Africa/Johannesburg'],
  ['Singapore', 'Singapore', 'Singapore', 1.2897, 103.8501, 'Asia/Singapore'],
  ['Rio de Janeiro', 'Rio de Janeiro', 'Brazil', -22.9068, -43.1729, 'America/Sao_Paulo'],
  ['Paris', 'Île-de-France', 'France', 48.8566, 2.3522, 'Europe/Paris'],
  ['Sydney', 'New South Wales', 'Australia', -33.8688, 151.2093, 'Australia/Sydney'],
  ['Honolulu', 'Hawaii', 'United States', 21.3069, -157.8583, 'Pacific/Honolulu'],
  ['Anchorage', 'Alaska', 'United States', 61.2181, -149.9003, 'America/Anchorage'],
  ['Vancouver', 'British Columbia', 'Canada', 49.2827, -123.1207, 'America/Vancouver'],
  ['Los Angeles', 'California', 'United States', 34.0522, -118.2437, 'America/Los_Angeles'],
  ['Mexico City', 'Mexico City', 'Mexico', 19.4326, -99.1332, 'America/Mexico_City'],
  ['Bogotá', 'Bogotá D.C.', 'Colombia', 4.711, -74.0721, 'America/Bogota'],
  ['Manaus', 'Amazonas', 'Brazil', -3.119, -60.0217, 'America/Manaus'],
  ['Buenos Aires', 'Buenos Aires', 'Argentina', -34.6037, -58.3816, 'America/Argentina/Buenos_Aires'],
  ['Dakar', 'Dakar', 'Senegal', 14.7167, -17.4677, 'Africa/Dakar'],
  ['Cairo', 'Cairo', 'Egypt', 30.0444, 31.2357, 'Africa/Cairo'],
  ['Nairobi', 'Nairobi', 'Kenya', -1.2921, 36.8219, 'Africa/Nairobi'],
  ['Istanbul', 'Istanbul', 'Türkiye', 41.0082, 28.9784, 'Europe/Istanbul'],
  ['Mumbai', 'Maharashtra', 'India', 19.076, 72.8777, 'Asia/Kolkata'],
  ['Bangkok', 'Bangkok', 'Thailand', 13.7563, 100.5018, 'Asia/Bangkok'],
  ['Yakutsk', 'Sakha', 'Russia', 62.0272, 129.7322, 'Asia/Yakutsk'],
  ['Beijing', 'Beijing', 'China', 39.9042, 116.4074, 'Asia/Shanghai'],
  ['Auckland', 'Auckland', 'New Zealand', -36.8485, 174.7633, 'Pacific/Auckland'],
].map(([name, region, country, lat, lon, tz]) => ({ name, region, country, lat, lon, tz }));

const normalize = s => typeof s === 'string' ? s.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase() : '';
const byName = new Map(stations.map(p => [normalize(p.name), p]));
export function placeKey(place) {
  if (!Number.isFinite(place?.lat) || !Number.isFinite(place?.lon)) return '';
  // Search and the curated list can have slightly different city centers.
  // Never merge namesakes on the strength of the name alone.
  const listed = byName.get(normalize(place.name));
  const p = listed && Math.abs(listed.lat - place.lat) < 0.2 &&
    Math.abs(listed.lon - place.lon) < 0.2 ? listed : place;
  return p.lat.toFixed(4) + ',' + p.lon.toFixed(4);
}

const storageKey = 'pangea.discovery.v1';
const freshness = 15 * 60 * 1000;
// A single worldwide request can exceed the provider's response budget.
// Let each small batch populate its section as soon as it arrives.
const batchSize = 7;
const maxSaved = 80;

function restore() {
  const cityCache = new Map();
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey));
    if (!Array.isArray(saved)) return cityCache;
    for (const item of saved.slice(-maxSaved)) {
      const weather = cleanWeather(item?.weather, true);
      if (!weather || typeof item.key !== 'string' || !/^-?\d+\.\d{4},-?\d+\.\d{4}$/.test(item.key)) continue;
      const checkedAt = Number.isFinite(item.checkedAt) && item.checkedAt <= Date.now() ? item.checkedAt : 0;
      cityCache.set(item.key, { weather, checkedAt, failed: !checkedAt });
    }
  } catch { /* Storage can be disabled. Keep caching in memory. */ }
  return cityCache;
}

function save(cache) {
  const entries = [];
  for (const [key, entry] of cache) {
    if (entry.weather) entries.push({ key, weather: entry.weather, checkedAt: entry.failed ? 0 : entry.checkedAt });
  }
  try { sessionStorage.setItem(storageKey, JSON.stringify(entries.slice(-maxSaved))); }
  catch { /* The current tab remains usable without storage. */ }
}

function fresh(entry, now) {
  return entry && !entry.failed && now >= entry.checkedAt &&
    now - entry.checkedAt < freshness && !!cleanWeather(entry.weather);
}

// A pending promise belongs to a set of keys. A newly selected city does
// not have to wait for, cancel, or re-fetch the rest of the world.
export function createDiscoveryStore() {
  const cache = restore();
  const pending = new Map();
  const listeners = new Set();
  let watched = new Set();
  let snapshot;
  function publish() {
    const records = {};
    const now = Date.now();
    for (const [key, entry] of cache) {
      const weather = cleanWeather(entry.weather, true) ? entry.weather : null;
      const status = weather ? (fresh(entry, now) ? 'live' : 'stale') :
        pending.has(key) ? 'loading' : 'offline';
      records[key] = { weather, status };
    }
    snapshot = { records, busy: pending.size > 0 };
    listeners.forEach(notify => notify());
  }
  publish();

  async function fetchGroup(entries) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    let readings = [];
    try {
      readings = await readWeatherBatch(entries.map(([, p]) => p), controller.signal);
    } catch { /* The previous reading, if any, stays available as stale. */ }
    finally { clearTimeout(timeout); }

    const checkedAt = Date.now();
    entries.forEach(([key], i) => {
      const result = readings[i];
      const weather = result || cleanWeather(cache.get(key)?.weather, true);
      cache.delete(key);
      cache.set(key, { weather, checkedAt, failed: !result });
      pending.delete(key);
    });
    // An open player can visit many more cities than the user has pinned.
    // Keep recent visits bounded without evicting active stations or requests.
    for (const key of cache.keys()) {
      if (cache.size <= maxSaved) break;
      if (!watched.has(key) && !pending.has(key)) cache.delete(key);
    }
    save(cache);
    publish();
  }

  function update(places, { retry = false, force = false } = {}) {
    if (!force) watched = new Set(places.map(placeKey));
    const wait = new Set();
    const missing = new Map();
    const now = Date.now();
    for (const place of places) {
      const key = placeKey(place);
      if (!key) continue;
      if (pending.has(key)) { wait.add(pending.get(key)); continue; }
      const previous = cache.get(key);
      if (!force && fresh(previous, now)) continue;
      if (!force && !retry && previous?.failed && now >= previous.checkedAt &&
          now - previous.checkedAt < freshness) continue;
      if (!previous) cache.set(key, { weather: null, checkedAt: 0, failed: false });
      if (!missing.has(key)) missing.set(key, place);
    }
    const entries = Array.from(missing);
    for (let offset = 0; offset < entries.length; offset += batchSize) {
      const group = entries.slice(offset, offset + batchSize);
      const task = fetchGroup(group);
      for (const [key] of group) pending.set(key, task);
      wait.add(task);
    }
    if (entries.length) publish();
    return Promise.all(wait);
  }

  return {
    update,
    subscribe(notify) { listeners.add(notify); return () => listeners.delete(notify); },
    getSnapshot() { return snapshot; }
  };
}

/**
 * Include pinned and currently tuned cities in extraPlaces. Records are keyed
 * by placeKey. Only live records should count for "raining now" and "night".
 * refresh() retries misses, refresh(place) explicitly reloads just one city.
 */
export function useDiscovery(extraPlaces = []) {
  const [store] = useState(createDiscoveryStore);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  // Unstable caller arrays and ordering are common as the tuner re-renders.
  const signature = JSON.stringify((extraPlaces || []).filter(Boolean).map(
    p => [p.name, p.region, p.country, p.lat, p.lon, p.tz]
  ).sort());
  const places = useMemo(() => {
    const extras = JSON.parse(signature).map(([name, region, country, lat, lon, tz]) =>
      cleanPlace({ name, region, country, lat, lon, tz })).filter(Boolean);
    return [...stations, ...extras];
  }, [signature]);
  const refresh = useCallback(place => placeKey(place)
    ? store.update([place], { force: true })
    : store.update(places, { retry: true }), [store, places]);

  useEffect(() => {
    const check = () => store.update(places);
    const resume = () => { if (!document.hidden) check(); };
    const online = () => store.update(places, { retry: true });
    check();
    // Cheap local check. Only expired entries reach the network.
    const timer = setInterval(check, 30000);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', online);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', online);
    };
  }, [store, places]);

  return { ...state, refresh };
}
