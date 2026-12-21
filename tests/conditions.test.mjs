import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  cities, cleanPlace, cleanWeather, findPlaces, locateCity, readWeather
} from '../src/weather.js';

const now = Date.UTC(2026, 0, 5, 12, 10);
const readingTime = Date.UTC(2026, 0, 5, 12, 0);

// No request leaves the test process, including when a test forgets its fixture.
beforeEach(t => {
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected request'));
});

function respond(body, status = 200) {
  fetch.mock.mockImplementation(async (_url, options) => {
    options?.signal?.throwIfAborted();
    return Response.json(body, { status });
  });
}

const city = {
  city: 'Example', region: 'Region', country: 'United Kingdom', timezone: 'Europe/London',
  latitude: '51.52873', longitude: '-0.16891', ip: '192.0.2.1', organization: 'Example network'
};

function forecast(values = {}) {
  return {
    utc_offset_seconds: 0,
    current_units: {
      time: 'unixtime', interval: 'seconds', temperature_2m: '°C', is_day: '',
      precipitation: 'mm', rain: 'mm', showers: 'mm', snowfall: 'cm', weather_code: 'wmo code',
      cloud_cover: '%', wind_speed_10m: 'km/h', relative_humidity_2m: '%'
    },
    current: {
      time: readingTime / 1000, interval: 900, temperature_2m: 1.8, is_day: 1, precipitation: 0.7,
      rain: 0.1, showers: 0.2, snowfall: 0.28, weather_code: 71, cloud_cover: 98,
      wind_speed_10m: 11, relative_humidity_2m: 91, ...values
    }
  };
}

test('automatic location retains only city fields and sends coarse coordinates for weather', async () => {
  respond(city);
  const place = await locateCity();
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, 'https://get.geojs.io/v1/ip/geo.json');
  assert.equal(options.credentials, 'omit');
  assert.equal(options.referrerPolicy, 'no-referrer');
  assert.equal(options.cache, 'no-store');
  assert.deepEqual(place, {
    name: 'Example', region: 'Region', country: 'United Kingdom',
    lat: 51.5, lon: -0.2, tz: 'Europe/London'
  });
  respond(forecast());
  await readWeather(place);
  const request = new URL(fetch.mock.calls[1].arguments[0]);
  assert.equal(request.searchParams.get('latitude'), '51.5');
  assert.equal(request.searchParams.get('longitude'), '-0.2');
  assert.ok(!request.href.includes(city.ip));
});

test('incomplete IP responses cannot become a guessed city or a zero coordinate', async () => {
  for (const invalid of [
    { city: 'Unknown' }, { country: null }, { latitude: ' ' }, { longitude: '181' },
    { timezone: 'NoSuch/Zone' }, { timezone: '+01:00' }
  ]) {
    respond({ ...city, ...invalid });
    await assert.rejects(locateCity(), /city unavailable/i);
  }
});

test('manual selections keep city-center precision and strip unrelated fields', () => {
  for (const place of cities) {
    assert.deepEqual(cleanPlace({ ...place, ip: city.ip }), place);
  }
  assert.equal(cleanPlace(null), null);
  assert.equal(cleanPlace({ ...cities[0], lat: '0' }), null);
});

test('search encodes input, drops invalid rows, and returns at most six valid places', async () => {
  const row = {
    name: 'São Paulo', country: 'Brazil', admin1: 'São Paulo',
    latitude: -23.55, longitude: -46.63, timezone: 'America/Sao_Paulo'
  };
  respond({ results: [null, { ...row, latitude: 95 }, ...Array(7).fill(row)] });
  const places = await findPlaces('  São Paulo & region  ');
  const url = new URL(fetch.mock.calls[0].arguments[0]);
  assert.equal(url.hostname, 'geocoding-api.open-meteo.com');
  assert.equal(url.searchParams.get('name'), 'São Paulo & region');
  assert.equal(places.length, 6);
  assert.deepEqual(places[0], {
    name: 'São Paulo', country: 'Brazil', region: 'São Paulo',
    lat: -23.55, lon: -46.63, tz: 'America/Sao_Paulo'
  });
});

test('empty search, no matches, and a malformed response are distinguishable', async () => {
  assert.deepEqual(await findPlaces(' x '), []);
  await assert.rejects(findPlaces('x'.repeat(201)), RangeError);
  assert.equal(fetch.mock.callCount(), 0);
  respond({ generationtime_ms: 0.3 }); // Open-Meteo omits results on no match.
  assert.deepEqual(await findPlaces('No match'), []);
  respond({ results: [{}] });
  await assert.rejects(findPlaces('Malformed'), /valid places/);
});

test('weather uses UTC milliseconds and separates liquid rain, total precipitation, and snow', async () => {
  respond(forecast());
  const weather = await readWeather({ lat: 0, lon: 0 });
  const url = new URL(fetch.mock.calls[0].arguments[0]);
  assert.equal(url.hostname, 'api.open-meteo.com');
  assert.equal(url.searchParams.get('timeformat'), 'unixtime');
  assert.equal(url.searchParams.get('timezone'), 'GMT');
  assert.deepEqual(weather, {
    time: readingTime, interval: 900, temp: 1.8, day: 1, rain: 0.3, showers: 0.2, precip: 0.7,
    snow: 0.28, wind: 11, cloud: 98, humidity: 91, code: 71
  });
});

test('weather rejects invalid coordinates, altered units, missing data, and impossible readings', async () => {
  await assert.rejects(readWeather({ lat: 91, lon: 0 }), RangeError);
  assert.equal(fetch.mock.callCount(), 0);
  const wrongUnits = forecast();
  wrongUnits.current_units.wind_speed_10m = 'mph';
  respond(wrongUnits);
  await assert.rejects(readWeather(cities[0]), /units/);
  for (const invalid of [
    { interval: 0 }, { is_day: 2 }, { temperature_2m: null }, { wind_speed_10m: '10' },
    { cloud_cover: 101 }, { relative_humidity_2m: -1 }, { weather_code: 100 },
    { rain: -0.1 }, { showers: -0.1 }, { snowfall: -1 }, { time: now / 1000 + 301 }
  ]) {
    respond(forecast(invalid));
    await assert.rejects(readWeather(cities[0]), /units|range/, JSON.stringify(invalid));
  }
});

test('old data is never live and expires from the last-known cache after a day', async () => {
  respond(forecast({ time: now / 1000 - 3600 }));
  await assert.rejects(readWeather(cities[0]), /stale/);
  respond(forecast());
  const current = await readWeather(cities[0]);
  const old = { ...current, time: now - 3600000 };
  assert.equal(cleanWeather(old), null);
  assert.deepEqual(cleanWeather(old, true), old);
  assert.equal(cleanWeather({ ...old, time: now - 86400001 }, true), null);
});

test('provider failures and caller cancellation propagate through each adapter', async () => {
  for (const request of [locateCity, s => readWeather(cities[0], s), s => findPlaces('Kyoto', s)]) {
    respond({}, 429);
    await assert.rejects(request(), { status: 429 });
    respond({ error: true });
    await assert.rejects(request(), /service response/);
    await assert.rejects(request(AbortSignal.abort()), { name: 'AbortError' });
  }
});
