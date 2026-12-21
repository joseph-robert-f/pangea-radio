// Read the engine's decisions rather than duplicating its weather classifier.
// Only w holds displayable conditions. The synth also gets standby parameters
// when a station has no weather, and those must never look like measurements.
import { cityPhrase, explainArrangement, instrumentName, weatherScore } from './music.js';
import { stationStatus } from './views.js';
import { localTime, temperature, windSpeed } from './tuner.js';

const blank = '—';
function amount(value, imperial, snow = false) {
  if (!Number.isFinite(value)) return blank;
  const n = imperial ? value / (snow ? 2.54 : 25.4) : value;
  const unit = imperial ? 'in' : snow ? 'cm' : 'mm';
  const digits = imperial ? 3 : 2;
  const rounded = Number(n.toFixed(digits));
  return (n > 0 && !rounded ? '<' + 10 ** -digits : rounded) + ' ' + unit;
}

function readingLabel(w, place, reading, preset) {
  if (preset) return stationStatus.preset;
  if (!w || !['live','stale'].includes(reading?.status))
    return reading?.status === 'loading' ? stationStatus.loading : stationStatus.offline;
  const age = stationStatus[reading.status];
  return place?.tz && w.time ? age + ' · ' + localTime(w.time, place.tz) : age;
}

// Compare only a continuous input. Keep the selected arrangement (including
// its pace) fixed so this does not pretend an unrelated orchestration is playing.
function specificEffects(weather, score, w, imperial, reply) {
  if (!w) return {};
  const calm = weatherScore({...weather, wind:0}).bpm;
  const clear = weatherScore({...weather, cloud:0}).bpm;
  const target = score.bpm;
  const rainRate = amount(w.rain * 3600 / w.interval, imperial);
  return {
    light: 'It’s in ' + score.key + ' at ' + target + ' BPM.',
    temp: score.cold > .2 ? 'The cold softens the start of each note.' :
      'Warmer weather makes the notes brighter.',
    wind: target > calm ? 'Wind speeds up the music from ' + calm + ' to ' + target + ' BPM.' :
      'The wind’s too light to change the tempo.',
    cloud: clear > target ? 'Clouds slow the beat from ' + clear + ' to ' + target + ' BPM.' :
      'Clouds soften the high notes.',
    humidity: 'Higher humidity lets notes ring longer.',
    rain: w.rain ? 'That’s ' + rainRate + ' per hour.' :
      score.rain > 0 ? 'This pattern adds a few drops even when there’s no measurable rain.' :
      'Rain adds a patter to the Drops layer.',
    snow: 'Snow slows the beat and lets notes ring longer.',
    condition: 'Weather instrument · ' + reply
  };
}

export function explainStation({ weather, score, w, place, reading, preset, imperial, bank }) {
  const call = cityPhrase(weather);
  const arrangement = explainArrangement(weather);
  const reply = instrumentName(arrangement.voice);
  const basic = arrangement.id === 'standby';
  const period = w?.interval ? ' in ' + Math.round(w.interval / 60) + ' min' : '';
  const status = readingLabel(w, place, reading, preset);
  // Location and loading failures already have a single actionable notice in App.
  const notice = !w && reading?.status === 'offline' ? 'Pangea uses a standby melody until the weather updates.' :
    w && basic && !bank?.failed ? 'Loading the weather instrument…' : '';

  const signals = [
    {
      id: 'light', label: 'Daylight', value: w ? w.day ? 'Day' : 'Night' : blank,
      effect: 'Key & tempo', layers: [0, 2, 3, 4],
      detail: 'Each weather pattern has a day and a night version.',
    },
    {
      id: 'temp', label: 'Temperature', value: temperature(w, imperial),
      effect: 'Tone', layers: [0, 2, 3],
      detail: w ? '' : 'Cold weather softens the start of each note.',
    },
    {
      id: 'wind', label: 'Wind', value: windSpeed(w, imperial),
      effect: 'Tempo & stereo', layers: [0, 2, 3, 4, 5],
      detail: 'Stronger winds spread the instruments farther apart and turn up the Air layer.',
    },
    {
      id: 'cloud', label: 'Cloud cover', value: w ? w.cloud + '%' : blank,
      effect: 'Chords', layers: [0, 2, 4],
      detail: weather.style === 'ambient' ? 'In Ambient, clear skies can raise the top note of a chord by an octave.' :
        !w ? 'Clouds soften the high notes.' : '',
    },
    {
      id: 'humidity', label: 'Humidity', value: w ? w.humidity + '%' : blank,
      effect: 'Reverb', layers: [0, 2, 3, 5],
      detail: w ? '' : 'Higher humidity lets notes ring longer.',
    },
    {
      id: 'rain', label: 'Rain', value: amount(w?.rain, imperial),
      effect: 'Repeated notes', layers: [3, 4, 6],
      detail: (w?.rain ? amount(w.rain, imperial) + period + '. ' : '') +
        'In heavy rain, the weather instrument can repeat a note half a beat later.',
    },
    {
      id: 'snow', label: 'Snowfall', value: amount(w?.snow, imperial, true),
      effect: 'Note length', layers: [0, 2, 3, 4, 6],
      detail: w?.snow ? amount(w.snow, imperial, true) + period + '.' :
        !w ? 'Snow slows the beat and lets notes ring longer.' : '',
    },
    {
      id: 'condition', label: 'Conditions', value: w ? weather.presetName || score.title : blank,
      effect: 'Arrangement', layers: [0, 1, 2, 3, 4, 6],
      detail: 'The weather picks the second instrument, the chords and the bass rhythm.',
    },
  ];
  const effects=specificEffects(weather,score,w,imperial,reply);
  for(const signal of signals) signal.insight=effects[signal.id] || '';
  return { lead: call.instrument, reply, authored: call.authored, signals, status, notice };
}

// Assigned by the synth at four-bar boundaries. The three middle passages can
// rotate, so identify the current one using the emitted part, never a timer.
export const sections = [
  ['Opening', 'The full city melody.'],
  ['Answer', 'The weather instrument takes the lead.'],
  ['Clearing', 'Fewer notes and a lighter beat.'],
  ['Variation', 'A phrase built from the end of the melody.'],
  ['Lift', 'A stronger beat.'],
  ['Return', 'The beat eases up before the next cycle.'],
];

export function arcPosition({ bar, part, arrangementId }, expectedId) {
  if (!Number.isInteger(bar) || bar < 0 || !sections[part] ||
      (arrangementId && expectedId && arrangementId !== expectedId)) return null;
  return { index: bar % 24, pass: Math.floor(bar / 24) + 1, section: part };
}
