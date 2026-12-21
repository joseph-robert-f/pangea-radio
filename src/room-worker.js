import { createMusic } from './music.js';
import { createMusic as originalMusic } from './legacy.js';
import { measure } from './loudness.js';

// A fixed clock makes the performance independent of the listener's audio device.
const rate = 48000;
const length = 14 * rate;
const block = 128;

self.onmessage = ({ data }) => {
  try {
    const { original, weather, levels, seed } = data;
    const engine = (original ? originalMusic : createMusic)(rate, weather, seed);
    engine.setLevels(levels);
    const left = new Float32Array(length), right = new Float32Array(length);
    for (let i = 0; i < length; i += block) {
      engine.render(left.subarray(i, i + block), right.subarray(i, i + block));
    }

    // Taper before measuring so the matched level reflects the actual excerpt.
    let peak = 0;
    for (let i = 0; i < length; i++) {
      const envelope = Math.min(1, i / (rate * .01), (length - 1 - i) / (rate * .25));
      left[i] *= envelope;
      right[i] *= envelope;
      peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
    }
    if (!Number.isFinite(peak)) throw Error('Invalid performance');
    const lufs = peak > .00001 ? measure(left, right, rate) : -Infinity;
    const silent = peak < .00001 || !Number.isFinite(lufs);
    const gain = silent ? 0 : Math.min(.90 / peak, 10 ** ((-22 - lufs) / 20));
    for (let i = 0; i < length; i++) {
      left[i] *= gain;
      right[i] *= gain;
    }
    self.postMessage({ left, right, rate, silent, level: silent ? null : lufs + 20 * Math.log10(gain) },
      [left.buffer, right.buffer]);
  } catch {
    self.postMessage({ error: true });
  }
};
