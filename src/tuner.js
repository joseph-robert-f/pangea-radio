import {profiles} from './profiles.js';
// Preserve the original five quick picks and their stable indices.
const favorites=['clear-day','rain-day','clear-night','wind-night','snow-day'];
export const presetList = [...favorites.map(id=>profiles.find(p=>p.id===id)),...profiles.filter(p=>!favorites.includes(p.id))];
export const presets = presetList.map(p=>[p.name,p.icon,p.weather]);
export const styles = [['ambient','Ambient'],['lofi','Lo-fi'],['minimal','Minimal']];
const clear = profiles[0].weather;
// A temporary sound while conditions load, never shown as weather data.
export const standby = { ...clear, temp:16, wind:4, cloud:55, day:0 };
export const layers = ['Chords', 'Bass', 'City', 'Weather', 'Pulse', 'Air', 'Drops'];

export function temperature(w, imperial) {
  return w ? Math.round(imperial ? 32 + w.temp * 1.8 : w.temp) + (imperial ? '°F' : '°C') : '—';
}
export function windSpeed(w, imperial) {
  return w ? Math.round(imperial ? w.wind * .621371 : w.wind) + (imperial ? ' mph' : ' km/h') : '—';
}
export function elapsed(seconds) {
  const pair = v => String(v).padStart(2, '0');
  return (seconds >= 3600 ? Math.floor(seconds / 3600) + ':' : '') +
    pair(Math.floor(seconds / 60) % 60) + ':' + pair(seconds % 60);
}
export function localTime(date, zone) {
  if (!date || !zone) return '—';
  return new Intl.DateTimeFormat('en-US', {timeZone: zone, hour:'numeric', minute:'2-digit'}).format(date);
}
