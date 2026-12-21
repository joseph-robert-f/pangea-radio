import test from 'node:test';
import assert from 'node:assert/strict';
import { cityPhrase, createMusic, weatherScore } from '../src/music.js';
import { stations } from '../src/discovery.js';
import { presets } from '../src/tuner.js';

const styles = ['ambient','lofi','minimal'];
const rate = 48000;

function tune(place, style, i = 0) {
  return { ...presets[i][2], style, city:place.name, lat:place.lat, lon:place.lon };
}

test('every world station has its own recognizable call across styles and forecasts', () => {
  const calls = new Set();
  for (const place of stations) {
    const call = cityPhrase(tune(place,'ambient'));
    for (const style of styles) {
      assert.deepEqual(cityPhrase(tune(place,style,2)), call);
    }
    calls.add(JSON.stringify([call.degrees,call.ticks]));
  }
  assert.equal(calls.size,stations.length);
});

test('different cities change the sound of the melody even in identical weather', () => {
  const render = place => {
    const signal = new Float32Array(rate*2);
    const music = createMusic(rate,tune(place,'ambient'),712);
    music.setLevels([0,0,1,0,0,0,0]);
    const right = new Float32Array(128);
    for (let i=0; i<signal.length; i+=128) music.render(signal.subarray(i,i+128),right);
    return signal;
  };
  const home = render(stations[0]);
  const other = render(stations[1]);
  assert.deepEqual(home,render(stations[0]));
  assert.ok(home.some((v,i) => Math.abs(v-other[i])>.02));
});

test('night changes key, softens and slows all three clear-sky arrangements', () => {
  for (const style of styles) {
    const day = weatherScore(tune(stations[0],style));
    const night = weatherScore(tune(stations[0],style,2));
    assert.ok(day.bpm > night.bpm);
    assert.ok(day.bright > night.bright);
    assert.notEqual(day.key,night.key);
  }
});

test('pulse layers have distinct accents even when two styles share a tempo', () => {
  function beatPeaks(style) {
    const weather = tune(stations[0],style);
    const music = createMusic(rate,weather,20);
    music.setLevels([0,0,0,0,1,0,0]);
    const step = rate*60/weatherScore(weather).bpm/4;
    const left = new Float32Array(128), right = new Float32Array(128);
    const peak = Array(16).fill(0);
    for (let t=0;t<16*step;t+=128) {
      music.render(left,right);
      for (let i=0;i<128 && t+i<16*step;i++) {
        const k = Math.floor((t+i)/step);
        peak[k] = Math.max(peak[k],Math.abs(left[i]));
      }
    }
    return peak;
  }
  const ambient = beatPeaks('ambient');
  const lofi = beatPeaks('lofi');
  const minimal = beatPeaks('minimal');
  assert.ok(lofi[7] > 2*lofi[8], 'swung kick anticipates beat three');
  assert.ok(minimal[8] > 2*minimal[7], 'straight kick lands on beat three');
  assert.ok(Math.max(...ambient) < Math.min(lofi[7],minimal[8]), 'ambient pulse stays gentle');
});

test('rapid retuning keeps the stereo signal bounded, continuous and mixed', () => {
  const music = createMusic(rate,tune(stations[0],'ambient'),181);
  music.setLevels([1,1,1,0,1,1,1]);
  const left = new Float32Array(128), right = new Float32Array(128);
  let lastL = 0, lastR = 0;
  for (let i=0; i<32; i++) {
    music.setWeather(tune(stations[i%stations.length],styles[i%3],i%presets.length));
    let maximum = 0, step = 0;
    for (let block=0; block<48; block++) {
      music.render(left,right);
      for (let j=0;j<left.length;j++) {
        maximum = Math.max(maximum,Math.abs(left[j]),Math.abs(right[j]));
        step = Math.max(step,Math.abs(left[j]-lastL),Math.abs(right[j]-lastR));
        lastL=left[j]; lastR=right[j];
      }
    }
    assert.ok(maximum>.001 && maximum<1, 'unexpected silence, invalid samples or clipping');
    assert.ok(step<.25, 'abrupt sample discontinuity during tuning');
    assert.equal(music.meters().levels[3],0,'a muted layer must stay muted');
  }
});
