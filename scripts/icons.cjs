// Keep the UI offline-capable and avoid shipping two complete icon sets.
const fs = require('node:fs');
const svg = {};
function collect(set, keys) {
  const pack = require('@iconify-json/' + set + '/icons.json');
  for (const key of keys.split(' ')) {
    if (!pack.icons[key]) throw Error(key);
    svg[key] = { width: pack.width, height: pack.height, ...pack.icons[key] };
  }
}
collect('pixelarticons', 'volume-x volume-2 sun moon-stars drop wind cloud snowflake radio-signal chevron-down minus close square refresh map-pin alarm-clock check globe home map map-pin-home radio-tower cloud-moon cloud-sun clock chevron-right chevron-left chevron-up arrow-right search refresh gear gear-solid sliders sliders-horizontal audio-waveform shuffle sun-solid moon star heart pin circle-info zap headphone plus keyboard-music compass');
collect('ic', 'baseline-play-arrow baseline-pause baseline-square baseline-star baseline-circle baseline-push-pin baseline-music-note');
fs.writeFileSync('src/icons.json', JSON.stringify(svg, null, 2) + '\n');
