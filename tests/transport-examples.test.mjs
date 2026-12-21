import test from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { useRadio } from '../src/useRadio.js';
import { profileById } from '../src/profiles.js';

// Drive the real transport and its event listeners, with a controllable
// AudioWorklet installation so we can select an example during startup.
async function setup(t, moduleReady, savedMix) {
  let radio;
  const actions = {};
  const session = {setActionHandler(name, callback) { actions[name] = callback; }};
  const storage = new Map();
  if (savedMix) storage.set('pangea.radio.mix.v1',savedMix);
  const contexts = [], changes = [], starts = [];
  const node = () => ({connect() {}, disconnect() {}});
  class Worklet {
    constructor(ctx, name, {processorOptions}) { starts.push(processorOptions.weather); }
    port = {postMessage(m) { if (m.weather) changes.push(m.weather); }, close() {}};
    connect() {}
    disconnect() {}
  }
  class Audio {
    constructor() { contexts.push(this); }
    currentTime = 0;
    sampleRate = 48000;
    state = 'running';
    destination = node();
    audioWorklet = {addModule: () => moduleReady};
    resumes = 0;
    async resume() { this.resumes++; this.state='running'; }
    async suspend() { this.state='suspended'; }
    async close() { this.state='closed'; }
    createAnalyser = node;
    createGain = () => ({...node(),gain:{setTargetAtTime:value=>{this.level=value;}}});
    createBuffer = () => ({});
    createBufferSource = () => ({...node(),start() {}});
  }
  const win = Object.assign(new EventTarget(), {
    HTMLIFrameElement:class {}, HTMLInputElement:class {}, HTMLElement:class {},
    AudioContext:Audio, AudioWorkletNode:Worklet,
  });
  win.document = Object.assign(new EventTarget(),{nodeType:9, defaultView:win, hidden:false});
  const globals = {
    window:win, document:win.document, navigator:{mediaSession:session}, AudioWorkletNode:Worklet,
    IS_REACT_ACT_ENVIRONMENT:true,
    localStorage:{getItem:key=>storage.get(key), setItem:(key,value)=>storage.set(key,value)},
  };
  const before = Object.keys(globals).map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]);
  for (const [key,value] of Object.entries(globals))
    Object.defineProperty(globalThis,key,{configurable:true,value});
  const root = createRoot(Object.assign(new EventTarget(),{
    nodeType:1, nodeName:'DIV', tagName:'DIV', ownerDocument:document, namespaceURI:'http://www.w3.org/1999/xhtml',
  }));
  t.after(async()=>{
    await act(async()=>root.unmount());
    for (const [name,desc] of before) {
      if (desc) Object.defineProperty(globalThis,name,desc);
      else delete globalThis[name];
    }
  });
  function Probe({weather, loadingBank}) { radio=useRadio(weather,loadingBank); return null; }
  const tune = (id, extra, loadingBank=false)=>act(async()=>root.render(createElement(StrictMode,null,
    createElement(Probe,{weather:{...profileById(id).weather,...extra},loadingBank}))));
  await tune('clear-day');
  return {actions, session, contexts, tune, changes, starts, get radio(){return radio;},
    get saved(){return storage.get('pangea.radio.mix.v1');}};
}

test('unmuting a drag to zero restores the starting volume, including after a reload',async t=>{
  const app = await setup(t);
  const {setVolume, toggleMute} = app.radio;
  await act(async()=>{ app.radio.play(); setVolume(.38); });
  const [audio] = app.contexts;
  assert.equal(audio.level,.38);
  await act(async()=>{ for (const value of [.22,.05,.01,0]) setVolume(value,.38); });
  assert.equal(audio.level,0);
  assert.ok(app.radio.muted);
  const saved = app.saved;
  await act(async()=>toggleMute());
  assert.equal(audio.level,.38);
  await t.test('reloaded volume', async child=>{
    const restored = await setup(child,undefined,saved);
    assert.ok(restored.radio.muted);
    await act(async()=>restored.radio.toggleMute());
    assert.equal(restored.radio.volume,.38);
  });
});

test('zero from a key press or a key held down restores the previous gain, even after a legacy save',async t=>{
  const app = await setup(t,undefined,'{"volume":0}');
  const {setVolume, toggleMute} = app.radio;
  assert.ok(app.radio.muted);
  await act(async()=>toggleMute());
  assert.equal(app.radio.volume,.72);
  await act(async()=>{ setVolume(.35); setVolume(0); toggleMute(); });
  assert.equal(app.radio.volume,.35);
  await act(async()=>{ setVolume(.02,.35); setVolume(.01,.35); setVolume(0,.35); toggleMute(); });
  assert.equal(app.radio.volume,.35);
  await act(async()=>{ setVolume(.01); setVolume(0); toggleMute(); });
  assert.equal(app.radio.volume,.01);
});

test('unmuting each layer restores its own pre-drag level, including after a reload',async t=>{
  const app = await setup(t);
  const starts = [1,.85,.60,.55,.45,.30,.15];
  const {setLevel, toggleLayer} = app.radio;
  await act(async()=>starts.forEach((level,i)=>setLevel(i,level)));
  for (const value of [.12,.07,0]) {
    await act(async()=>starts.forEach((start,i)=>setLevel(i,value,start)));
    assert.deepEqual(app.radio.levels,starts.map(()=>value));
  }
  const saved = app.saved;
  await act(async()=>starts.forEach((_,i)=>toggleLayer(i)));
  assert.deepEqual(app.radio.levels,starts);
  await t.test('reloaded mix', async child=>{
    const restored = await setup(child,undefined,saved);
    assert.deepEqual(restored.radio.levels,starts.map(()=>0));
    await act(async()=>starts.forEach((_,i)=>restored.radio.toggleLayer(i)));
    assert.deepEqual(restored.radio.levels,starts);
  });
});

test('a deliberate low City level survives speaker toggles and separate changes to zero',async t=>{
  const app = await setup(t);
  const {setLevel, toggleLayer} = app.radio;
  const city = 2;
  await act(async()=>{ setLevel(city,.6,1); setLevel(city,.07,1); });
  await act(async()=>toggleLayer(city));
  assert.equal(app.radio.levels[city],0);
  await act(async()=>toggleLayer(city));
  assert.equal(app.radio.levels[city],.07);
  await act(async()=>{ setLevel(city,.01,.07); setLevel(city,0,.07); toggleLayer(city); });
  assert.equal(app.radio.levels[city],.07);
  await act(async()=>{ setLevel(city,.01); setLevel(city,0); toggleLayer(city); });
  assert.equal(app.radio.levels[city],.01);
});

test('Examples pause the station once and require explicit Play across retunes, focus and media keys',async t=>{
  const app = await setup(t);
  const {pauseForExample, play, toggle, pause, setLevel} = app.radio;
  assert.equal(app.radio.resumeRequired,false);
  await act(async()=>{ setLevel(3,.53); play(); });
  assert.ok(app.radio.playing);
  const [audio] = app.contexts;
  const before = app.saved;
  audio.currentTime=9.4;
  await act(async()=>{ pauseForExample(); play(); app.actions.play(); });
  assert.equal(audio.level,0);
  assert.equal(app.radio.seconds,9);
  assert.equal(app.session.playbackState,'paused');
  assert.ok(app.radio.resumeRequired);
  assert.ok(app.radio.resumeSuggested);
  await app.tune('storm-night');
  assert.equal(app.radio.pauseForExample,pauseForExample);
  await act(async()=>{
    pauseForExample();
    pause(); // A sleep timer firing should not release the hold.
    app.actions.stop();
    await audio.suspend();
    document.hidden=true;
    document.dispatchEvent(new Event('visibilitychange'));
    document.hidden=false;
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('pageshow'));
    audio.onstatechange();
    app.actions.play();
    play();
  });
  assert.equal(audio.resumes,1);
  assert.ok(!app.radio.playing && !app.radio.loading && app.radio.resumeRequired);
  assert.equal(app.radio.resumeSuggested,false,'timer cancelled Resume radio');
  assert.equal(app.saved,before);
  assert.equal(app.radio.levels[3],.53);
  await act(async()=>toggle());
  assert.equal(app.contexts.length,1);
  assert.ok(app.radio.playing && !app.radio.resumeRequired);
  assert.equal(app.session.playbackState,'playing');
  assert.equal(audio.resumes,2);
  assert.equal(audio.level,app.radio.volume);
  assert.equal(app.saved,before);
  await act(async()=>app.actions.pause());
  await act(async()=>app.actions.play());
  assert.ok(app.radio.playing,'ordinary media controls still work after Play');
});

test('Play and station selection both stop the current clip before resuming the same station graph',async t=>{
  const app = await setup(t);
  await act(async()=>app.radio.play());
  const [audio] = app.contexts;
  for (const start of [app.radio.playStation,app.radio.toggle]) {
    let stopped = false;
    await act(async()=>app.radio.pauseForExample());
    await act(async()=>app.radio.pauseForExample(()=>{
      assert.equal(audio.level,0);
      stopped = true;
    }));
    assert.ok(app.radio.resumeSuggested,'switching clips preserves the previous play state');
    await act(async()=>app.actions.play());
    assert.ok(!stopped && !app.radio.playing);
    await act(async()=>start());
    assert.ok(stopped);
    assert.ok(app.radio.playing && !app.radio.resumeRequired && !app.radio.resumeSuggested);
    assert.equal(app.contexts.length,1);
  }
});

test('An example chosen before Radio ever plays does not start its graph',async t=>{
  const app = await setup(t);
  await act(async()=>{ app.radio.pauseForExample(); app.radio.play(); app.actions.play(); });
  assert.equal(app.contexts.length,0);
  assert.ok(app.radio.resumeRequired && !app.radio.loading);
  assert.equal(app.radio.resumeSuggested,false);
  await act(async()=>app.radio.toggle());
  assert.ok(app.radio.playing && !app.radio.resumeRequired);
});

test('A pending worklet cannot restart Radio after an example takes over',async t=>{
  let installed;
  const app = await setup(t,new Promise(resolve=>{ installed=resolve; }));
  await act(async()=>app.radio.toggle());
  assert.ok(app.radio.loading);
  await act(async()=>app.radio.pauseForExample());
  await act(async()=>installed());
  assert.ok(app.radio.resumeRequired && !app.radio.playing && !app.radio.loading);
  assert.equal(app.contexts[0].level,0);
  await act(async()=>app.radio.toggle());
  assert.ok(app.radio.playing && !app.radio.resumeRequired);
  assert.equal(app.contexts.length,1);
});

test('an active retune waits through weather and bank loading, then plays just the selected opening',async t=>{
  const app=await setup(t);
  await act(async()=>app.radio.play());
  await app.tune('clear-day',{city:'Tokyo',status:'loading'});
  await app.tune('drizzle-day',{city:'Tokyo',status:'live'},true);
  assert.equal(app.changes.length,0);
  await app.tune('drizzle-day',{city:'Tokyo',status:'live',arrangement:{id:'drizzle-day'}});
  assert.deepEqual(app.changes.map(w=>[w.city,w.arrangement.id]),[['Tokyo','drizzle-day']]);
  assert.equal(app.starts.length,1);
  assert.ok(app.radio.playing);
});

test('startup, offline weather and failed banks do not wait for a new reading',async t=>{
  const app=await setup(t);
  await app.tune('clear-day',{city:'London',status:'loading'});
  await act(async()=>app.radio.play());
  assert.equal(app.starts[0].city,'London');
  await app.tune('clear-day',{city:'Tokyo',status:'offline'});
  await app.tune('clouds-night',{city:'Singapore',status:'live'},true);
  await app.tune('clouds-night',{city:'Singapore',status:'live'},false);
  assert.deepEqual(app.changes.map(w=>w.city),['Tokyo','Singapore']);
});

test('a stalled retune falls back and a newer selection cancels any older fallback',async t=>{
  const app=await setup(t);
  await act(async()=>app.radio.play());
  t.mock.timers.enable({apis:['setTimeout']});
  await app.tune('clear-day',{city:'Tokyo',status:'loading'});
  t.mock.timers.tick(750);
  await app.tune('clouds-night',{city:'Singapore',status:'live'},true);
  t.mock.timers.tick(750);
  assert.equal(app.changes.length,0);
  t.mock.timers.tick(500);
  assert.deepEqual(app.changes.map(w=>w.city),['Singapore']);
  await app.tune('clear-day',{city:'London',status:'loading'});
  await app.tune('drizzle-day',{city:'Tokyo',status:'live',arrangement:{id:'drizzle-day'}});
  t.mock.timers.tick(2000);
  assert.deepEqual(app.changes.map(w=>w.city),['Singapore','Tokyo']);
});
