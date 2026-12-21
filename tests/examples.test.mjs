import test from 'node:test';
import assert from 'node:assert/strict';
import { createExamples } from '../src/examples.js';
import { createMusic, weatherScore } from '../src/music.js';
import { profileById, loadArrangement } from '../src/profiles.js';

const weather = { ...profileById('storm-day').weather, city:'Tokyo', lat:35.68, lon:139.65,
  style:'minimal', arrangement:await loadArrangement('storm-day') };
const idle = { layer:null, loading:false, error:null, duration:0 };

// Only Web Audio I/O is stubbed. Each request runs the production stereo synth.
function setup(t) {
  const reports = [], nodes = [], gains = [];
  const node = () => ({connect(next){ this.output=next; }, disconnect(){ this.output=null; }});
  class AudioContext {
    currentTime = 3;
    sampleRate = 44100;
    destination = node();
    async resume() { this.state='running'; }
    async suspend() { this.state='suspended'; }
    async close() { this.state='closed'; }
    createBuffer(channels,length,sampleRate) {
      const data = Array.from({length:channels},()=>new Float32Array(length));
      return { length, sampleRate, getChannelData:i=>data[i] };
    }
    createBufferSource() {
      const source = {...node(), start(t){ this.startAt=t; }, stop(t){ this.stopAt=t; }};
      nodes.push(source);
      return source;
    }
    createGain() {
      const gain = {value:1, cancelScheduledValues(){},
        setValueAtTime(value){ this.value=value; },
        setTargetAtTime(value){ this.value=value; },
        linearRampToValueAtTime(value,time){ this.ramp=[value,time]; }};
      gains.push(gain);
      return {...node(),gain};
    }
  }
  const ctx = new AudioContext();
  const previous = Object.getOwnPropertyDescriptor(globalThis,'window');
  globalThis.window = {webkitAudioContext:class {constructor(){return ctx;}}};
  const deck = createExamples(update=>reports.push(update));
  t.after(()=>{
    deck.dispose();
    if (previous) Object.defineProperty(globalThis,'window',previous);
    else delete globalThis.window;
  });
  return {ctx,deck,nodes,gains,reports};
}

test('About plays exactly two isolated bars from the first attack, then goes idle', async t=>{
  const {ctx,deck,nodes,gains,reports} = setup(t);
  const duration = 480 / weatherScore(weather).bpm;
  for (const layer of [2,3]) {
    const started = ctx.currentTime;
    const loading = deck.play(layer,weather,.51);
    assert.deepEqual(reports.at(-1),{layer,duration,loading:true,error:null});
    assert.equal(deck.progress(),0);
    await loading;
    assert.deepEqual(reports.at(-1),{layer,duration,loading:false,error:null});
    const source = nodes.at(-1), {buffer} = source;
    assert.equal(gains[0].value,.51);
    assert.equal(source.startAt,started+.15);
    assert.equal(deck.progress(),0);
    assert.equal(buffer.length,Math.round(ctx.sampleRate*duration));

    // Compare with the synth's independent solo path, including the very
    // first block. Any leakage from the drums or weather bed changes the PCM.
    const engine = createMusic(ctx.sampleRate,weather,1971);
    engine.setSolo(layer);
    const left = new Float32Array(buffer.length), right = new Float32Array(buffer.length);
    for (let i=0; i<buffer.length; i+=128)
      engine.render(left.subarray(i,i+128),right.subarray(i,i+128));
    const notes = engine.meters().events;
    assert.ok(notes.length && notes.every(n=>n.layer===layer));
    for (const [i,expected] of [left,right].entries()) {
      const actual = buffer.getChannelData(i);
      assert.ok(actual.some(v=>Math.abs(v)>.01));
      const count = buffer.length - Math.round(ctx.sampleRate*.16);
      assert.ok(actual.subarray(0,count).every((v,i)=>v===expected[i]));
      assert.ok(Math.abs(actual.at(-1))===0);
    }
    ctx.currentTime = source.startAt + duration/2;
    assert.ok(Math.abs(deck.progress()-.5)<1e-9);
    ctx.currentTime += duration;
    assert.equal(deck.progress(),1);
    source.onended();
    assert.equal(deck.progress(),0);
    assert.deepEqual(reports.at(-1),idle);
    assert.equal(ctx.state,'suspended');
  }
  assert.equal(nodes.length,2);
});

test('Switch and stop fade out, a stale end does not cancel the new sound, and mute wins',async t=>{
  const {ctx,deck,nodes,gains,reports} = setup(t);
  await deck.play(2,weather,.3);
  ctx.currentTime += .5;
  const loading = deck.play(3,weather,.41);
  assert.ok(nodes[0].stopAt>ctx.currentTime);
  assert.deepEqual(gains[1].ramp,[0,nodes[0].stopAt]);
  deck.setVolume(0);
  assert.equal(gains[0].value,0);
  await loading;
  assert.equal(gains[0].value,0);
  nodes[0].onended();
  assert.equal(reports.at(-1).layer,3);
  assert.equal(ctx.state,'running');
  deck.setVolume(.22);
  assert.equal(gains[0].value,.22);
  deck.stop();
  assert.deepEqual(gains[2].ramp,[0,nodes[1].stopAt]);
  assert.deepEqual(reports.at(-1),idle);
  nodes[1].onended();
  assert.equal(reports.length,5);
  assert.equal(ctx.state,'suspended');
});

test('Superseded, stopped and disposed loads cannot start playback or report stale errors',async t=>{
  const {ctx,deck,nodes,reports} = setup(t);
  const blocked = Promise.withResolvers();
  ctx.resume = () => blocked.promise;
  const first = deck.play(2,weather,.5);
  ctx.resume = async()=>{};
  const second = deck.play(3,weather,.6);
  blocked.reject(new Error('Interrupted'));
  await first;
  assert.equal(reports.at(-1).layer,3);
  deck.stop();
  await second;
  assert.deepEqual(reports.at(-1),idle);
  ctx.resume = async()=>{ throw Error('Unavailable'); };
  await deck.play(3,weather,.6);
  assert.equal(reports.at(-1).layer,null);
  assert.match(reports.at(-1).error,/Try again/);
  ctx.resume = async()=>{};
  const final = deck.play(2,weather,.5);
  deck.dispose();
  const count = reports.length;
  await final;
  await deck.play(3,weather,.5);
  assert.equal(reports.length,count);
  assert.equal(nodes.length,0);
});
