import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPlace, readWeatherBatch } from '../src/weather.js';
import { createDiscoveryStore, placeKey, stations } from '../src/discovery.js';

const quarter = 15 * 60 * 1000;
const [tokyo, london, ny] = stations;
const batches = Math.ceil(stations.length / 7);
const extra = { name: 'Oslo', region: 'Oslo', country: 'Norway', lat: 59.91, lon: 10.75, tz: 'Europe/Oslo' };
const row = (store, city) => store.getSnapshot().records[placeKey(city)];
let now;

function reading(place, index = 0) {
  return {
    latitude: place.lat, longitude: place.lon,
    // The actual service omits location_id on its first row.
    ...(index ? { location_id: index } : {}),
    utc_offset_seconds: 0,
    current_units: {
      time: 'unixtime', interval: 'seconds', temperature_2m: '°C', is_day: '',
      precipitation: 'mm', rain: 'mm', showers: 'mm', snowfall: 'cm',
      weather_code: 'wmo code', cloud_cover: '%', wind_speed_10m: 'km/h', relative_humidity_2m: '%'
    },
    current: {
      time: Math.floor(now / 1000), interval: 900, temperature_2m: index, is_day: index % 2,
      precipitation: 0.8, rain: 0.5, showers: 0.3, snowfall: 0,
      weather_code: 61, cloud_cover: 90, wind_speed_10m: 7, relative_humidity_2m: 84
    }
  };
}

function forecast(url) {
  const { searchParams, hostname } = new URL(url);
  assert.equal(hostname, 'api.open-meteo.com');
  const lat = searchParams.get('latitude').split(',').map(Number);
  const lon = searchParams.get('longitude').split(',').map(Number);
  const rows = lat.map((v, i) => reading({ lat: v, lon: lon[i] }, i));
  return Response.json(rows.length === 1 ? rows[0] : rows);
}

beforeEach(t => {
  now = Date.UTC(2026, 6, 8, 15);
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'fetch', async url => forecast(url));
  const storage = new Map();
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: key => storage.get(key) ?? null, setItem: (k, v) => storage.set(k, v)
  } });
  t.after(() => { delete globalThis.sessionStorage; });
});

test('curated cities have usable coordinates, unique keys, and IANA time zones', () => {
  assert.ok(stations.length >= 20);
  assert.equal(new Set(stations.map(placeKey)).size, stations.length);
  for (const p of stations) assert.deepEqual(cleanPlace(p), p);
  assert.equal(placeKey(null), '');
  const match = { ...ny, lat: 40.71427, lon: -74.00597 };
  assert.equal(placeKey(match), placeKey(ny));
  assert.notEqual(placeKey({ ...match, lat: 53, lon: 0 }), placeKey(ny));
});

test('four small station batches share in-flight work and preserve city ordering', async () => {
  const store = createDiscoveryStore();
  const first = store.update(stations);
  assert.equal(row(store, tokyo).status, 'loading');
  assert.equal(store.getSnapshot().busy, true);
  const repeat = store.update(stations.map(place => ({ ...place })));
  assert.equal(fetch.mock.callCount(), batches);
  assert.deepEqual(fetch.mock.calls.map(c=>new URL(c.arguments[0]).searchParams.get('latitude').split(',').length),[7,7,7,5]);
  await Promise.all([first, repeat]);
  assert.equal(store.getSnapshot().busy, false);
  assert.equal(Object.keys(store.getSnapshot().records).length, stations.length);
  stations.forEach((p, i) => {
    assert.equal(row(store, p).status, 'live');
    assert.equal(row(store, p).weather.temp, i % 7);
    assert.equal(row(store, p).weather.rain, 0.8);
  });
});

test('the session cache lasts 15 minutes even across remounts, with targeted manual refresh', async () => {
  await createDiscoveryStore().update(stations);
  now += quarter - 1;
  const store = createDiscoveryStore();
  await store.update(stations, { retry: true });
  assert.equal(fetch.mock.callCount(), batches);
  assert.equal(row(store, london).status, 'live');
  now += 1;
  const request = store.update(stations);
  assert.equal(row(store, london).status, 'stale');
  await request;
  assert.equal(fetch.mock.callCount(), 2 * batches);
  assert.equal(row(store, london).weather.time, now);
  await store.update([london], { force: true });
  assert.equal(fetch.mock.callCount(), 2 * batches + 1);
  assert.equal(new URL(fetch.mock.calls.at(-1).arguments[0]).searchParams.get('latitude'), String(london.lat));
});

test('a new city can resolve while the world request is slow and survive its completion', async () => {
  let release;
  fetch.mock.mockImplementationOnce(url => new Promise(resolve => { release = () => resolve(forecast(url)); }));
  const store = createDiscoveryStore();
  const first = store.update(stations);
  const extended = store.update([...stations, extra, { ...extra }]);
  await store.update([extra]);
  assert.equal(row(store, extra).status, 'live');
  assert.equal(row(store, tokyo).status, 'loading');
  assert.equal(row(store, stations[8]).status, 'live');
  assert.equal(store.getSnapshot().busy, true);
  release();
  await Promise.all([first, extended]);
  assert.equal(fetch.mock.callCount(), batches + 1);
  assert.equal(row(store, extra).status, 'live');
  assert.equal(store.getSnapshot().busy, false);
});

test('partial, shifted, invalid or duplicate responses never leak across station keys', async () => {
  const sample = [tokyo, london, ny];
  const partial = [reading(tokyo), reading(ny, 2)];
  fetch.mock.mockImplementationOnce(async () => Response.json(partial));
  const rows = await readWeatherBatch(sample);
  assert.equal(rows[0].temp, 0);
  assert.equal(rows[1], null);
  assert.equal(rows[2].temp, 2);
  const malformed = sample.map(reading);
  malformed[0].current.interval = 0;
  malformed[1].latitude = tokyo.lat;
  malformed.push(reading(ny, 2));
  fetch.mock.mockImplementationOnce(async () => Response.json(malformed));
  assert.deepEqual(await readWeatherBatch(sample), [null, null, null]);
});

test('only failed records are retried, and older readings stay stale until recovery', async () => {
  const store = createDiscoveryStore();
  await store.update([tokyo, london]);
  const londonTime = row(store, london).weather.time;
  now += quarter;
  const partial = [tokyo, london, extra].map(reading);
  partial[1].current.rain = null;
  partial[2].current.wind_speed_10m = -1;
  fetch.mock.mockImplementationOnce(async () => Response.json(partial));
  await store.update([tokyo, london, extra]);
  assert.equal(row(store, tokyo).status, 'live');
  assert.equal(row(store, london).status, 'stale');
  assert.equal(row(store, london).weather.time, londonTime);
  assert.deepEqual(row(store, extra), { weather: null, status: 'offline' });
  await store.update([tokyo, london, extra]);
  assert.equal(fetch.mock.callCount(), 2);
  await store.update([tokyo, london, extra], { retry: true });
  assert.equal(fetch.mock.callCount(), 3);
  const params = new URL(fetch.mock.calls[2].arguments[0]).searchParams;
  assert.equal(params.get('latitude'), [london.lat, extra.lat].join(','));
  assert.equal(row(store, london).status, 'live');
  assert.equal(row(store, extra).status, 'live');
});

test('failures never promote stale data on reload, and snapshots expire after a day', async () => {
  const store = createDiscoveryStore();
  await store.update(stations);
  fetch.mock.mockImplementation(async () => Response.json({}, { status: 429 }));
  await store.update([tokyo], { force: true });
  const restored = createDiscoveryStore();
  assert.equal(row(restored, tokyo).status, 'stale');
  assert.equal(row(restored, london).status, 'live');
  now += 86400001;
  await restored.update(stations);
  for (const p of stations) assert.deepEqual(row(restored, p), { weather: null, status: 'offline' });
});

test('a failed global batch leaves other cities live and retry requests only the missing seven', async () => {
  const store = createDiscoveryStore();
  fetch.mock.mockImplementationOnce(async () => { throw new DOMException('Timed out', 'AbortError'); });
  await store.update(stations);
  assert.equal(fetch.mock.callCount(), batches);
  stations.forEach((p, i) => assert.equal(row(store, p).status, i < 7 ? 'offline' : 'live'));
  await store.update(stations, { retry: true });
  assert.equal(fetch.mock.callCount(), batches + 1);
  assert.equal(new URL(fetch.mock.calls.at(-1).arguments[0]).searchParams.get('latitude'),
    stations.slice(0, 7).map(p=>p.lat).join(','));
  for(const p of stations) assert.equal(row(store, p).status, 'live');
});
