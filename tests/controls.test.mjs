import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { cities } from '../src/weather.js';
import { layers } from '../src/tuner.js';

// Transform the real JSX in memory, with no listening port or browser.
const vite = await createServer({
  configFile: false,
  root: fileURLToPath(new URL('../', import.meta.url)),
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  esbuild: { jsx: 'automatic' },
});
after(() => vite.close());
const { Frame, Fader, Mixer, Timer, City, searchMessages } = await vite.ssrLoadModule('/src/Controls.jsx');
const { default: WeatherLibrary } = await vite.ssrLoadModule('/src/WeatherLibrary.jsx');
const render = (component, props) => renderToStaticMarkup(createElement(component, props));

test('the main player remains a focus destination for the compact player', () => {
  const html = render(Frame, { name: 'Radio', id: 'player', tabIndex: -1 });
  assert.match(html, /<section[^>]*id="player"/);
  assert.match(html, /tabindex="-1"/i);
});

test('volume exposes a named 1% range and rounds its displayed value', () => {
  const html = render(Fader, { label: 'Volume', value: 0.385 });
  assert.match(html, /type="range"/);
  assert.match(html, /aria-label="Volume"/);
  assert.match(html, /aria-valuetext="39%"/);
  assert.match(html, /min="0" max="100" step="1" value="39"/);
});

test('touch scrolling cannot change a fader, even before pointer cancellation', () => {
  const changes = [];
  let input;
  function Probe() {
    input = Fader({label:'City', value:0.6, change:(...args)=>changes.push(args)}).props.children.props;
    return null;
  }
  render(Probe);
  const track = {
    getBoundingClientRect:()=>({left:0, width:118}),
    setPointerCapture() {},
    valueAsNumber:90
  };
  const touch = (x, y) => ({pointerId:1, pointerType:'touch', isPrimary:true,
    clientX:x, clientY:y, currentTarget:track, preventDefault() {}});
  input.onPointerDown(touch(99, 120));
  input.onChange(touch(99, 120)); // Chrome can send this before the first move.
  input.onPointerMove(touch(98, 115));
  input.onPointerMove(touch(100, 98));
  input.onPointerCancel(touch(100, 98));
  input.onPointerDown(touch(99, 120));
  input.onPointerMove(touch(100, 104));
  input.onPointerUp(touch(85, 96));
  assert.deepEqual(changes, []);

  input.onPointerDown(touch(99, 120));
  assert.deepEqual(changes, []);
  input.onPointerUp(touch(99, 120));
  assert.deepEqual(changes, [[0.9, 0.6]]);
  input.onPointerDown(touch(69, 120));
  input.onPointerMove(touch(39, 121));
  input.onPointerUp(touch(0, 122));
  assert.deepEqual(changes.slice(1), [[0.3, 0.6], [0, 0.6]]);
});

test('each mixer layer has a separate named mute control and fader', () => {
  const levels = [0, 0.01, 0.23, 0.6, 0.88, 0.99, 1];
  const html = render(Mixer, { radio: { levels } });
  assert.deepEqual(layers.slice(2, 4), ['City', 'Weather']);
  assert.equal(html.match(/type="range"/g)?.length, 7);
  layers.forEach((name, index) => {
    assert.ok(html.includes('aria-label="' + name + '"'));
    assert.ok(html.includes('aria-label="' + (levels[index] ? 'Mute ' : 'Unmute ') + name + '"'));
  });
  assert.match(html, /aria-label="Close dialog"/);
  assert.match(html, />Reset layers</);
  assert.match(render(Mixer, { radio: { levels: levels.map(() => 0) } }), /All layers muted/);
});

test('sleep timer only exposes cancellation for an active countdown', () => {
  const off = render(Timer, { left: 0 });
  assert.doesNotMatch(off, /Cancel timer/);
  for (const minutes of [15, 30, 60]) assert.ok(off.includes(minutes + ' min'));
  const on = render(Timer, { left: 3600 });
  assert.match(on, /role="timer"[^>]*>1:00:00/);
  assert.match(on, /Cancel timer/);
  for (const html of [on, off]) {
    assert.match(html, /id="timer-delay">Pause after</);
    assert.match(html, /role="group" aria-labelledby="timer-delay"/);
  }
});

test('home search includes suggested cities, IP limits and a manual bypass', () => {
  const html = render(City, { place: { name: 'Quito', country: 'Ecuador' } });
  assert.match(html, /Quito, Ecuador/);
  assert.match(html, /type="search" aria-label="Search cities"/);
  assert.match(html, /aria-label="Suggested cities"/);
  for (const city of cities) assert.ok(html.includes(city.name));
  assert.match(html, />If you don’t pick a home city, GeoJS estimates your city from your IP address\.</);
  assert.match(html, /Use automatic lookup/);
  assert.equal(searchMessages.empty, 'No matches. Try another spelling.');
});

test('the map keeps keyboard controls and distinguishes namesakes', async () => {
  const {default: PixelMap} = await vite.ssrLoadModule('/src/PixelMap.jsx');
  const places = [
    {name:'Portland', region:'Oregon', country:'United States', lat:45.52, lon:-122.66},
    {name:'Portland', region:'Maine', country:'United States', lat:43.66, lon:-70.25},
  ];
  const html = render(PixelMap, {places, records:{}, active:places[0]});
  assert.match(html, /aria-label="Station map" aria-describedby="map-keys"/);
  assert.match(html, /id="map-keys"[^>]*>Use the arrow keys.*Enter or Space/);
  for (const place of places) assert.ok(html.includes('aria-label="Portland, ' + place.region + ', United States"'));
});

test('only a weather preset offers a return to city weather', () => {
  const defaults = {
    place: cities[0], radio: { levels: [1], playing: true }, bank: {},
    preset: 0, reading: { status: 'live' }
  };
  const station = render(WeatherLibrary, defaults);
  assert.match(station, /Live weather/);
  assert.doesNotMatch(station, /Use city weather/);
  const stale = render(WeatherLibrary, { ...defaults, reading: { status: 'stale' } });
  assert.match(stale, /Last reading/);
  assert.doesNotMatch(stale, /Live weather/);
  const simulated = render(WeatherLibrary, { ...defaults, preset: 2 });
  assert.match(simulated, /Cold rain preset/);
  assert.match(simulated, /Use city weather/);
  assert.doesNotMatch(simulated, /Live weather/);
  const held = render(WeatherLibrary, { ...defaults, radio: { levels: [1], resumeRequired: true } });
  assert.doesNotMatch(held, /Press Play on Radio/);
  assert.match(held, /aria-label="Play radio"/);
});

test('About offers Resume only when interrupted and disables silent clips', async () => {
  const {default: Examples} = await vite.ssrLoadModule('/src/Examples.jsx');
  const {profileById, loadArrangement} = await import('../src/profiles.js');
  const {weatherScore} = await import('../src/music.js');
  const w = profileById('rain-day').weather;
  const place = cities[0];
  const weather = {...w, ...place, city:place.name, status:'live', arrangement:await loadArrangement('rain-day')};
  const examples = (radio, expired=false) => render(Examples, {
    weather, w, place, score:weatherScore(weather), station:{}, bank:{}, expired,
    radio:{seconds:12, levels:[1], volume:.25, resumeRequired:true, ...radio},
  });
  assert.match(examples({}), /Back to Radio/);
  const interrupted = examples({resumeSuggested:true});
  assert.match(interrupted, /href="#radio".*Resume radio/);
  assert.doesNotMatch(interrupted, /Back to Radio|Press Play on Radio/);
  assert.match(examples({resumeSuggested:true},true), /Back to Radio/);
  const muted = examples({muted:true});
  assert.equal(muted.match(/aria-label="Listen to [^"]+"[^>]* disabled/g)?.length, 2);
  assert.match(muted, /Unmute to hear the clips/);
  assert.match(muted, /Unmute<\/button>/);
});

test('Radio and Performance reserve the footer for actions and never print a preset index', async t => {
  const {default: Instrument} = await vite.ssrLoadModule('/src/Instrument.jsx');
  const {profileById, loadArrangement} = await import('../src/profiles.js');
  const {weatherScore} = await import('../src/music.js');
  const {explainStation} = await import('../src/explain.js');
  const w = profileById('rain-day').weather;
  const place = cities[0];
  const weather = {...w, ...place, city: place.name, style:'ambient', status:'live', arrangement:await loadArrangement('rain-day')};
  const score = weatherScore(weather);
  const reading = {weather:w, status:'live'};
  const station = explainStation({weather, score, w, reading, place});
  const radio = {levels: layers.map(()=>1), volume: .7, seconds:0, bpm:score.bpm};
  const props = {weather, w, station, reading, place, pins:[], preset:0, radio, style:'ambient', score};
  const original = globalThis.document;
  globalThis.document = {fullscreenEnabled:false};
  t.after(()=>{ if (original === undefined) delete globalThis.document; else globalThis.document = original; });
  for (const view of ['radio','performance']) {
    const page = render(Instrument, {...props,view});
    assert.doesNotMatch(page, /cue field|>0<|Use city weather/);
    assert.match(page, /aria-label="Temperature, 5°C, tone"/);
    const muted = render(Instrument,{...props,view,radio:{...radio,playing:true,muted:true}});
    assert.match(muted, /aria-label="Unmute"/);
    assert.doesNotMatch(muted, /cue field/);
    const quiet = render(Instrument,{...props,view,radio:{...radio,levels:layers.map(()=>0)}});
    assert.match(quiet, /All layers muted/);
    assert.match(quiet, /Open mixer/);
    for (const name of ['City', 'Weather']) {
      assert.ok(quiet.includes('>' + name + '<span class="player-sr"> muted</span>'));
    }
    const error = render(Instrument,{...props,view,radio:{...radio,error:'Audio unavailable'}});
    assert.match(error, /role="alert">Audio unavailable/);
    const preset = render(Instrument, {...props, view, preset:2, weather:{...weather,status:'preset',presetName:'Cold rain'}});
    assert.match(preset, /Use city weather/);
    assert.doesNotMatch(preset, /Live weather/);
  }
});
