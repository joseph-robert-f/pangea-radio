import { useCallback, useEffect, useRef, useState } from 'react';
import { cities, cleanPlace, cleanWeather, locateCity, readWeather } from './weather.js';

const manualKey = 'pangea.manualCity';
const autoKey = 'pangea.approximateCity';
const weatherKey = 'pangea.lastConditions';
const retryMs = 15 * 60 * 1000;
const fallbackMessage = 'We couldn’t find your city, so we picked New York.';

// Storage may be blocked by a private window or an embedded browser.
function get(key) {
  try {
    const store = key === manualKey ? localStorage : sessionStorage;
    return JSON.parse(store.getItem(key));
  } catch { return null; }
}
function save(key, value) {
  try {
    const store = key === manualKey ? localStorage : sessionStorage;
    if (value) store.setItem(key, JSON.stringify(value));
    else store.removeItem(key);
  } catch { /* The current tab still works in memory. */ }
}

function selectedCity(place, locationSource, previous) {
  // Never display a previous city's conditions under the new city's name.
  const same = item => place && item?.place?.lat === place.lat && item?.place?.lon === place.lon;
  const last = same(previous) ? previous : get(weatherKey);
  const weather = same(last) ? cleanWeather(last.weather, true) : null;
  return {
    place, locationSource, weather, status: weather ? 'stale' : 'loading',
    error: locationSource === 'fallback' ? fallbackMessage : null
  };
}
function initialState() {
  const manual = cleanPlace(get(manualKey));
  if (manual) return selectedCity(manual, 'manual');
  const saved = get(autoKey);
  const age = Date.now() - saved?.savedAt;
  const city = age >= 0 && age < 6 * 3600000 ? cleanPlace(saved?.place, true) : null;
  return selectedCity(city, city ? 'auto' : 'loading');
}

// Give city lookup and conditions separate deadlines. A failed city request
// can still be followed by a successful weather request for the fallback city.
async function deadline(parent, ms, task) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  parent.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, ms);
  try { return await task(controller.signal); }
  finally {
    clearTimeout(timer);
    parent.removeEventListener('abort', abort);
  }
}

/**
 * The first visit estimates a city directly via GeoJS. Rounded coordinates
 * survive reloads in this tab for six hours. choosePlace(place) persists a
 * manual selection across sessions and skips GeoJS until autoLocate().
 * refresh() checks Open-Meteo immediately and retries automatic city lookup
 * if it failed. Both services retry every 15 minutes on failure.
 *
 * locationSource ('auto', 'manual', 'fallback', 'loading') identifies the
 * city independently from status ('live', 'stale', 'offline', 'loading').
 * A fallback can have live weather. Show error even then. Stale means last
 * known conditions for this city, offline means no usable conditions, and
 * loading may have neither a city nor a reading.
 */
export function useWeather() {
  const [state, setState] = useState(initialState);
  const current = useRef(state);
  const request = useRef(null);
  const timer = useRef(null);
  const due = useRef(0);

  const load = useCallback(async function load(selection) {
    clearTimeout(timer.current);
    request.current?.abort();
    const controller = new AbortController();
    const signal = controller.signal;
    request.current = controller;
    const publish = value => {
      current.current = value;
      setState(value);
    };

    let next = selection || current.current;
    if (!next.place || next.locationSource === 'fallback') {
      if (!next.place) publish(next);
      try {
        const place = await deadline(signal, 5000, locateCity);
        if (signal.aborted) return;
        save(autoKey, { place, savedAt: Date.now() });
        next = selectedCity(place, 'auto', current.current);
      } catch {
        if (signal.aborted) return;
        next = selectedCity(cities[0], 'fallback', current.current);
      }
    }
    const { place, locationSource } = next;
    const locationError = locationSource === 'fallback' ? fallbackMessage : null;
    // A background refresh can leave current conditions in place. An overdue
    // result is explicitly stale even while waiting for a reconnect.
    const weather = cleanWeather(next.weather, true);
    const status = !weather ? 'loading' :
      next.status === 'live' && cleanWeather(weather) ? 'live' : 'stale';
    publish({ place, locationSource, weather, status, error: locationError });

    try {
      const result = await deadline(signal, 10000, s => readWeather(place, s));
      if (signal.aborted) return;
      save(weatherKey, { place, weather: result });
      publish({ place, locationSource, weather: result, status: 'live', error: locationError });
    } catch {
      if (signal.aborted) return;
      const message = weather ? 'We couldn’t update the weather. This is the last reading.' : 'Weather unavailable.';
      publish({
        place, locationSource, weather, status: weather ? 'stale' : 'offline',
        error: locationError ? locationError + ' ' + message : message
      });
    }
    request.current = null;
    due.current = Date.now() + retryMs;
    timer.current = setTimeout(() => load(), retryMs);
  }, []);

  const choosePlace = useCallback(value => {
    const place = cleanPlace(value);
    if (!place) return;
    save(manualKey, place);
    save(autoKey, null);
    return load(selectedCity(place, 'manual', current.current));
  }, [load]);

  const autoLocate = useCallback(() => {
    save(manualKey, null);
    save(autoKey, null);
    return load(selectedCity(null, 'loading'));
  }, [load]);

  const refresh = useCallback(() => load(), [load]);

  useEffect(() => {
    // Defer until after Strict Mode's setup/cleanup check to send one request.
    let mounted = true;
    queueMicrotask(() => { if (mounted && !request.current) refresh(); });
    const resume = () => {
      if (!document.hidden && !request.current && Date.now() >= due.current) refresh();
    };
    const reconnect = () => { if (!request.current) refresh(); };
    const onStorage = event => {
      if (event.key !== manualKey) return;
      const place = cleanPlace(get(manualKey));
      if (place) load(selectedCity(place, 'manual', current.current));
      else load(selectedCity(null, 'loading'));
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('online', reconnect);
    document.addEventListener('visibilitychange', resume);
    return () => {
      mounted = false;
      clearTimeout(timer.current);
      request.current?.abort();
      request.current = null;
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('online', reconnect);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [load, refresh]);

  return { ...state, choosePlace, autoLocate, refresh };
}
