// Weather and place search by Open-Meteo (https://open-meteo.com/).
// Place names are based on GeoNames data (https://www.geonames.org/).
export const cities = [
  ['New York', 'New York', 'United States', 40.7128, -74.006, 'America/New_York'],
  ['Reykjavík', 'Capital Region', 'Iceland', 64.1466, -21.9426, 'Atlantic/Reykjavik'],
  ['Kyoto', 'Kyoto', 'Japan', 35.0116, 135.7681, 'Asia/Tokyo'],
  ['London', 'England', 'United Kingdom', 51.5072, -0.1276, 'Europe/London'],
  ['São Paulo', 'São Paulo', 'Brazil', -23.55, -46.63, 'America/Sao_Paulo'],
  ['Cape Town', 'Western Cape', 'South Africa', -33.9249, 18.4241, 'Africa/Johannesburg'],
].map(([name, region, country, lat, lon, tz]) => ({ name, region, country, lat, lon, tz }));

async function request(endpoint, params, signal, multiple = false) {
  const url = params ? endpoint + '?' + new URLSearchParams(params) : endpoint;
  const res = await fetch(url, {
    credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal
  });
  if (!res.ok) {
    const error = new Error('Request failed (' + res.status + ')');
    error.status = res.status;
    throw error;
  }
  const data = await res.json();
  if (!data || typeof data !== 'object' || Array.isArray(data) !== multiple || data.error)
    throw new Error('Invalid service response');
  return data;
}

function coordinates(lat, lon) {
  return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lon) && Math.abs(lon) <= 180;
}

// Whitelist the fields used by the player before any data goes into storage.
export function cleanPlace(place, approximate = false) {
  const text = v => typeof v === 'string' ? v.trim() : '';
  const name = text(place?.name), region = text(place?.region), country = text(place?.country);
  const tz = text(place?.tz);
  if (!name || !country || !tz || /^[+-]/.test(tz) || !coordinates(place.lat, place.lon)) return null;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { return null; }
  const round = n => approximate === true ? Math.round(n * 10) / 10 : n;
  return { name, region, country, lat: round(place.lat), lon: round(place.lon), tz };
}

// GeoJS uses the request's public IP. Neither an address parameter nor device
// location permission is needed. Retain only the city and coarse coordinates.
// https://www.geojs.io/docs/v1/endpoints/geo/ · https://www.geojs.io/privacy/
export async function locateCity(signal) {
  const { city, region, country, latitude, longitude, timezone } =
    await request('https://get.geojs.io/v1/ip/geo.json', null, signal);
  const coordinate = v => typeof v === 'string' && v.trim() ? Number(v) : v;
  const place = cleanPlace({
    name: city, region, country, lat: coordinate(latitude), lon: coordinate(longitude), tz: timezone
  }, true);
  if (!place || /^unknown$/i.test(place.name)) throw new Error('Approximate city unavailable');
  return place;
}

const units = {
  temperature_2m: '°C', is_day: '', precipitation: 'mm', rain: 'mm', showers: 'mm',
  snowfall: 'cm', weather_code: 'wmo code', cloud_cover: '%', wind_speed_10m: 'km/h',
  relative_humidity_2m: '%'
};
const weatherCodes = [0,1,2,3,45,48,51,53,55,56,57,61,63,65,66,67,71,73,75,77,80,81,82,85,86,95,96,97,99];
const within = (n, low, high) => Number.isFinite(n) && n >= low && n <= high;

// Also validate snapshots from session storage. Old readings can be presented
// as "last known" for a day, never returned as fresh by readWeather().
export function cleanWeather(value, cached = false) {
  const { time, interval, temp, day, rain, precip, wind, cloud, code, humidity, snow } = value || {};
  if (!Number.isSafeInteger(time) || !Number.isInteger(interval) || !within(interval, 1, 3600) ||
      !within(Date.now() - time, -300000, cached ? 86400000 : Math.max(interval * 2000, 1800000)) ||
      !within(temp, -110, 70) || (day !== 0 && day !== 1) || !within(wind, 0, 600) ||
      !within(cloud, 0, 100) || !within(humidity, 0, 100) || (value.showers !== undefined && !within(value.showers, 0, rain)) || !weatherCodes.includes(code) ||
      ![rain, precip, snow].every(v => within(v, 0, 1000))) return null;
  return { time, interval, temp, day, rain, precip, wind, cloud, code, humidity, snow,
    ...(value.showers===undefined?{}:{showers:value.showers}) };
}

function forecast(places, signal) {
  if (!places.every(p => coordinates(p?.lat, p?.lon)))
    throw new RangeError('Invalid weather coordinates');
  return request('https://api.open-meteo.com/v1/forecast', {
    latitude: places.map(p => p.lat).join(','),
    longitude: places.map(p => p.lon).join(','),
    current: Object.keys(units).join(','),
    temperature_unit: 'celsius', precipitation_unit: 'mm', wind_speed_unit: 'kmh',
    timeformat: 'unixtime', timezone: 'GMT'
  }, signal, places.length > 1);
}

function decodeWeather(data) {
  const c = data.current, u = data.current_units;
  if (!c || !u || data.utc_offset_seconds !== 0 || u.time !== 'unixtime' || u.interval !== 'seconds' ||
      !Number.isSafeInteger(c.time) || c.rain < 0 || c.showers < 0 ||
      Object.keys(units).some(k => u[k] !== units[k] || !Number.isFinite(c[k])))
    throw new Error('Missing weather values or unexpected units');
  // Time is UTC epoch milliseconds. Rain (mm) includes showers. Total
  // precipitation (mm) also includes snow's liquid equivalent. Snowfall is cm.
  // Accumulations cover the preceding interval in seconds, typically 900.
  const weather = cleanWeather({
    time: c.time * 1000, interval: c.interval, temp: c.temperature_2m, day: c.is_day,
    rain: Number((c.rain + c.showers).toFixed(3)), showers: Number(c.showers.toFixed(3)), precip: c.precipitation, snow: c.snowfall,
    wind: c.wind_speed_10m, cloud: c.cloud_cover, humidity: c.relative_humidity_2m, code: c.weather_code
  });
  if (!weather) throw new Error('Weather values are stale or out of range');
  return weather;
}

export async function readWeather(place, signal) {
  return decodeWeather(await forecast([place], signal));
}

// Multiple coordinates use the same fields and units as the home forecast.
// Open-Meteo returns a list, typically omitting location_id only on the first
// row. Never let an incomplete result shift another city's reading into a gap.
export async function readWeatherBatch(places, signal) {
  if (!places.length) return [];
  if (places.length === 1) return [await readWeather(places[0], signal)];
  const rows = await forecast(places, signal);
  const readings = Array(places.length).fill(null);
  const indexed = rows.some(row => row?.location_id != null);
  if (!indexed && rows.length !== places.length) return readings;
  const seen = new Set();
  rows.forEach((row, position) => {
    const i = row?.location_id ?? position;
    if (!Number.isInteger(i) || !places[i] || !row || row.error) return;
    if (indexed && position > 0 && row.location_id == null) return;
    if (seen.has(i)) { readings[i] = null; return; }
    seen.add(i);
    // Forecast coordinates identify the nearby model grid cell, not the
    // exact request point. Check gross mismatches even in a full-length list.
    if (!coordinates(row.latitude, row.longitude)) return;
    const dx = Math.abs(row.longitude - places[i].lon);
    if (Math.abs(row.latitude - places[i].lat) > 1 ||
        Math.min(dx, 360 - dx) * Math.cos(places[i].lat * Math.PI / 180) > 1) return;
    try { readings[i] = decodeWeather(row); } catch { /* Unusable for this city only. */ }
  });
  return readings;
}

// Match both the full address and the city + country shown in the tuner.
const placeText = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/[,\s]+/g, ' ').trim();

export function placeMatcher(query) {
  const term = placeText(query);
  return ({name, region, country}) => !!term && (
    placeText([name, region, country].join(' ')).includes(term) ||
    placeText([name, country].join(' ')).includes(term)
  );
}

async function geocode(term, signal) {
  const data = await request('https://geocoding-api.open-meteo.com/v1/search', {
    name: term, count: 6, language: 'en', format: 'json'
  }, signal);
  // Open-Meteo omits results for an empty search.
  if (data.results === undefined && Number.isFinite(data.generationtime_ms)) return [];
  if (!Array.isArray(data.results)) throw new Error('Invalid place search response');
  const places = data.results.map(row => cleanPlace({
    name: row?.name, region: row?.admin1, country: row?.country || row?.country_code,
    lat: row?.latitude, lon: row?.longitude, tz: row?.timezone
  })).filter(Boolean).slice(0, 6);
  if (data.results.length && !places.length) throw new Error('No valid places in search response');
  return places;
}

export async function findPlaces(query, signal) {
  if (typeof query !== 'string') throw new TypeError('Expected a place name');
  const term = query.trim().replace(/\s+/g, ' ');
  if (term.length < 2) return [];
  if (term.length > 200) throw new RangeError('Place name too long');
  // The whole lookup shares one timeout and is cancelled as the user types.
  if (AbortSignal.any && AbortSignal.timeout) {
    const timeout = AbortSignal.timeout(9000);
    signal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  }
  const places = await geocode(term, signal);
  if (places.length) return places;

  // Only split a name after a valid empty response. Without a comma, try
  // one or two trailing words for the region (e.g. Maine or New Mexico).
  const last = term.lastIndexOf(' ');
  const splits = term.includes(',') ? [term.indexOf(',')] :
    [last, term.lastIndexOf(' ', last - 1)];
  const matches = placeMatcher(term);
  for (const split of splits) {
    if (split < 2) break;
    const city = term.slice(0, split).trim();
    const name = placeText(city);
    const candidates = await geocode(city, signal);
    const qualified = candidates.filter(p => placeText(p.name) === name && matches(p));
    if (qualified.length) return qualified;
  }
  return [];
}
