import assert from 'node:assert/strict';
import test from 'node:test';
import { createMusic, weatherScore } from '../src/music.js';

const sunny = {
  day: 1, temp: 21, cloud: 0, rain: 0, snow: 0, wind: 4,
  humidity: 50, code: 0, interval: 900,
};
const rain = { ...sunny, day: 0, temp: 4, cloud: 98, rain: 3, code: 65 };

// Drive the engine with the same 128-sample blocks as the worklet.
function render(music, samples) {
  const left = new Float32Array(128);
  const right = new Float32Array(128);
  let peakL = 0, peakR = 0;
  for (let offset = 0; offset < samples; offset += left.length) {
    music.render(left, right);
    for (let i = 0; i < left.length; i++) {
      peakL = Math.max(peakL, Math.abs(left[i]));
      peakR = Math.max(peakR, Math.abs(right[i]));
    }
  }
  for (const peak of [peakL, peakR]) {
    assert.ok(Number.isFinite(peak) && peak <= 1, 'invalid or clipped sample');
  }
  return [peakL, peakR];
}

for (const rate of [44100, 48000]) {
  test(`weather changes smoothly during stereo playback at ${rate} Hz`, () => {
    const music = createMusic(rate, sunny, 181);
    assert.ok(render(music, rate).every(peak => peak > 0));
    const start = music.meters();
    assert.equal(start.levels[6], 0);
    assert.notEqual(start.chord, '—');

    music.setWeather(rain);
    assert.ok(render(music, rate).every(peak => peak > 0));
    const target = weatherScore(rain).bpm;
    const middle = music.meters().bpm;
    assert.ok(target < middle && middle < start.bpm, 'tempo should glide toward the new target');

    render(music, 12 * rate);
    const end = music.meters();
    assert.equal(Math.round(end.bpm), target);
    assert.ok(end.levels.every(level => level >= 0 && level <= 1));
    assert.ok(end.levels[6] > 0, 'rain stem should be audible');
  });
}

test('a saved muted mix starts silently and each stem can play in isolation', () => {
  const mute = Array(7).fill(0);
  const music = createMusic(48000, rain, 181);
  music.setLevels(mute);
  assert.deepEqual(render(music, 48000), [0, 0]);
  assert.deepEqual(music.meters().levels, mute);

  for (let solo = 0; solo < mute.length; solo++) {
    const stem = createMusic(48000, rain, 181);
    const levels = mute.map((_, i) => Number(i === solo));
    stem.setLevels(levels);
    assert.ok(render(stem, 48000).every(peak => peak > 0), `silent stem ${solo}`);
    assert.deepEqual(stem.meters().levels.map(value => Number(value > 0)), levels);
  }
});
