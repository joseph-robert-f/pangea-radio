import {cleanPlace, placeMatcher} from './weather.js';
import {placeKey, stations} from './discovery.js';
import {getPref} from './storage.js';
import {presetList,styles} from './tuner.js';

export function distinct(places) {
  const seen = new Set();
  return places.filter(p => {
    const k = placeKey(p);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
export const pinsKey = 'pins.v1';
export function readPins(unavailable = []) {
  const value = getPref(pinsKey, false);
  // A removed key clears the list. A blocked read must leave local edits intact.
  if (value === false) return unavailable;
  try {return distinct(JSON.parse(value ?? '[]').map(item => cleanPlace(item)));}
  catch {return [];}
}
export const canonical = place => stations.find(p => placeKey(p) === placeKey(place)) || place;
export const same = (a,b) => !!a && !!b && placeKey(a) === placeKey(b);
export const pinned = (pins,place) => pins.some(p => same(p,place));
export const rainNow = w => !!w && (w.rain > 0 || [51,53,55,56,57,61,63,65,66,67,80,81,82].includes(w.code));
export function iconFor(w) {
  if (!w) return 'cloud';
  if (w.code >= 95) return 'zap';
  if (w.snow || (w.code >= 71 && w.code <= 77) || [85,86].includes(w.code)) return 'snowflake';
  if (rainNow(w)) return 'drop';
  if (w.wind > 24) return 'wind';
  if (!w.day) return w.cloud > 50 ? 'cloud-moon' : 'moon-stars';
  return w.cloud > 75 ? 'cloud' : w.cloud > 30 ? 'cloud-sun' : 'sun';
}
const normalize = s => s.toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

function linkedCity(params) {
  const name = (params.get('city') || '').trim();
  if (!params.has('center')) return stations.find(p => normalize(p.name) === normalize(name)) || null;
  // A search result can be a namesake of a directory station.
  const parts = params.get('center').split(',');
  const region = params.get('region') || '', country = params.get('country'), tz = params.get('tz');
  if (parts.length !== 2 || parts.some(n => !/^-?\d{1,3}(?:\.\d+)?$/.test(n)) ||
      [name,region,country,tz].some(s => s?.length > 160 || /[\u0000-\u001f\u202a-\u202e]/.test(s))) return null;
  return cleanPlace({name,region,country,tz,lat:Number(parts[0]),lon:Number(parts[1])});
}

// A station link tunes this visit without changing the listener's saved home or style.
export function initialTuning(search, savedStyle) {
  const params = new URLSearchParams(search);
  const style = params.get('style');
  return {
    away: linkedCity(params),
    style: styles.find(([id]) => id === style)?.[0] ||
      styles.find(([id]) => id === savedStyle)?.[0] || 'ambient',
    preset: presetList.findIndex(p => p.id === params.get('preset')) + 1
  };
}

// Only a station chosen in the tuner or a shared link goes into the address.
// Never use the listener's detected or saved home as the fallback here.
export function stationURL(href, {away,style,preset}, includeStyle = false) {
  const url = new URL(href);
  const params = url.searchParams;
  const station = away && canonical(away);
  const custom = station && !stations.includes(station);
  function update(key, value) {
    if (value) params.set(key, value);
    else if (params.has(key)) params.delete(key);
  }
  update('city', custom ? station.name : station && normalize(station.name));
  if (custom || params.has('center')) {
    update('center', custom && [station.lat,station.lon].join(','));
    update('region', custom && station.region);
    update('country', custom && station.country);
    update('tz', custom && station.tz);
  }
  update('style', (includeStyle || station || preset || params.has('style')) && style);
  update('preset', presetList[preset-1]?.id);
  return url.href;
}

export function visiblePlaces({places,records,query,filter,pins,found=[]}) {
  const term = normalize(query.trim());
  const matchesQuery = placeMatcher(term);
  const matches = places.filter(p => {
    const entry = records[placeKey(p)];
    if (filter === 'pins' && !pinned(pins,p)) return false;
    if (filter === 'rain' && (entry?.status !== 'live' || !rainNow(entry.weather))) return false;
    if (filter === 'night' && (entry?.status !== 'live' || entry.weather?.day !== 0)) return false;
    return !term || matchesQuery(p);
  });
  if (!term) return matches;
  // Keep the directory's coordinates when the geocoder returns the same city.
  const results = filter==='all' ? distinct([...matches,...found]) : matches;
  return results.sort((a,b) => Number(normalize(b.name)===term) - Number(normalize(a.name)===term));
}

export function searchTarget({shown,query,pending,failed}) {
  const term = normalize(query.trim());
  if (pending || failed || !term || !shown.length) return null;
  if (shown.length===1) return shown[0];
  // Exact city names sort first. Two exact matches need an explicit choice.
  return normalize(shown[0].name)===term && normalize(shown[1].name)!==term ? shown[0] : null;
}

export function namesakes(places) {
  const first = new Map(), duplicates = new Set();
  for (const p of places) {
    const label = normalize([p.name,p.country].join('|'));
    if (first.has(label)) {
      duplicates.add(first.get(label));
      duplicates.add(p);
    } else first.set(label,p);
  }
  return duplicates;
}
export function mapPoint(p) {
  return {x:(p.lon+184)/368,y:Math.max(.035,Math.min(.965,(88-p.lat)/152))};
}
export function hitStations(places,width,height,x,y) {
  return places.map(p => {
    const pt = mapPoint(p);
    return {p, dx:Math.abs(x-pt.x*width),dy:Math.abs(y-pt.y*height)};
  }).filter(h=>h.dx<=22 && h.dy<=22)
    .sort((a,b)=>a.dx*a.dx+a.dy*a.dy-b.dx*b.dx-b.dy*b.dy).map(h=>h.p);
}
