import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { createDeck } from '../src/room-audio.js';
import { loadArrangement, profileById } from '../src/profiles.js';
import { measure } from '../src/loudness.js';

function mockGlobal(t, key, value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  t.after(() => descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key]);
}

test('Listening room worker renders repeatable, matched stereo previews with a safe silent solo', async t => {
  let clip;
  mockGlobal(t, 'self', { postMessage: data => { clip = data; } });
  await import('../src/room-worker.js');
  const render = async (id, original = false, levels = Array(7).fill(1)) => {
    const weather = { ...profileById(id).weather, city: 'Tokyo', lat: 35.6762, lon: 139.6503, style: 'ambient' };
    if (!original) weather.arrangement = await loadArrangement(id);
    clip = null;
    self.onmessage({ data: { weather, original, levels, seed: 4242 } });
    assert.ok(clip && !clip.error);
    assert.equal(clip.rate, 48000);
    for (const channel of [clip.left, clip.right]) {
      assert.equal(channel.length, 14 * clip.rate);
      assert.ok(channel.every(n => Math.abs(n) <= .900001));
      assert.equal(Math.abs(channel.at(-1)), 0);
    }
    return clip;
  };
  const rain = await render('rain-day');
  assert.ok(Math.abs(measure(rain.left, rain.right, rain.rate) + 22) < .05);
  assert.notDeepEqual(rain.left, rain.right);
  const repeat = await render('rain-day');
  assert.deepEqual(rain.left, repeat.left);
  assert.deepEqual(rain.right, repeat.right);
  const previous = await render('rain-day', true);
  assert.notDeepEqual(previous.left, rain.left);
  assert.ok(Math.abs(measure(previous.left, previous.right, previous.rate) + 22) < .05);
  const dry = await render('clear-day', true, [0, 0, 0, 0, 0, 0, 1]);
  assert.equal(dry.silent, true);
  assert.equal(dry.level, null);
  assert.ok(dry.left.every(n => n === 0));
});

function fakeRoom(t) {
  const jobs = [], starts = [], stops = [], state = {};
  const node = () => ({ connect: next => next, disconnect() {} });
  const ctx = {
    currentTime: 0, destination: node(), resumes: 0,
    async resume() { this.resumes++; }, async close() {},
    createGain() {
      return { ...node(), gain: {
        setValueAtTime() {}, cancelScheduledValues() {},
        linearRampToValueAtTime() {}, setTargetAtTime() {},
      } };
    },
    createAnalyser: node,
    createBuffer() {
      return { copyToChannel(samples) { this.id = samples[0]; } };
    },
    createBufferSource() {
      return { ...node(), start(time, offset) { starts.push({ id: this.buffer.id, time, offset, node: this }); },
        stop(time) { stops.push(time); } };
    },
  };
  mockGlobal(t, 'window', { AudioContext: class { constructor() { return ctx; } } });
  mockGlobal(t, 'Worker', class {
    postMessage(data) { this.input = data; jobs.push(this); }
    terminate() { this.stopped = true; }
    complete(n) {
      this.onmessage({ data: { left: Float32Array.of(n), right: Float32Array.of(n), rate: 48000, silent: false } });
    }
  });
  const deck = createDeck(next => Object.assign(state, next));
  t.after(() => deck.dispose());
  const sample = id => ({ key: id, original: true, city: { name: 'Tokyo' }, profile: profileById(id),
    style: 'ambient', levels: Array(7).fill(1), seed: 4242 });
  const a = { id: 'a', sample: sample('clear-day') }, b = { id: 'b', sample: sample('rain-day') };
  return { a, b, jobs, starts, stops, state, ctx, deck };
}

test('A superseded worker cannot start playback and pause survives render completion', async t => {
  const { deck, jobs, a, b, state, starts, ctx, stops } = fakeRoom(t);
  deck.play(a);
  assert.equal(ctx.resumes, 1, 'unlock synchronously in the play gesture');
  await setImmediate();
  deck.select(b);
  assert.ok(jobs[0].stopped);
  await setImmediate();
  jobs[0].complete(1);
  await setImmediate();
  assert.ok(state.loading);
  deck.pause();
  jobs[1].complete(2);
  await setImmediate();
  assert.equal(starts.length, 0);
  assert.equal(state.playing, false);
  assert.equal(state.loading, false);
  deck.play(b);
  assert.equal(starts[0].id, 2);
  ctx.currentTime = 4;
  deck.pause();
  assert.equal(state.elapsed, 4);
  assert.ok(stops[0] > ctx.currentTime, 'fade before disconnecting');
  deck.play(b);
  assert.equal(starts[1].offset, 4);
  deck.play(b, true);
  assert.equal(starts[2].offset, 0);
  assert.equal(state.elapsed, 0);
  starts[2].node.onended();
  assert.equal(state.playing, false);
  assert.equal(state.elapsed, 14);
  deck.play(b);
  assert.equal(starts[3].offset, 0);
  assert.equal(jobs.length, 2, 'replay uses cached buffer');
});

test('Changing samples after a partial pause never resumes the old take or offset', async t => {
  const { deck, a, b, starts, jobs, ctx, state } = fakeRoom(t);
  deck.play(a);
  await setImmediate();
  jobs[0].complete(1);
  await setImmediate();
  ctx.currentTime = 6.25;
  deck.pause();
  assert.equal(state.elapsed, 6.25);
  deck.select(b);
  deck.play(b);
  await setImmediate();
  assert.equal(starts.length, 1);
  assert.equal(state.elapsed, 0);
  jobs[1].complete(2);
  await setImmediate();
  assert.equal(starts[1].id, 2);
  assert.equal(starts[1].offset, 0);
  ctx.currentTime = 8.5;
  deck.pause();
  deck.select(a);
  await setImmediate();
  deck.play(a);
  assert.equal(starts[2].id, 1);
  assert.equal(starts[2].offset, 0);
});

test('Blind playback waits for both references and switches without revealing render timing', async t => {
  const { deck, jobs, a, b, starts, state } = fakeRoom(t);
  const x = { id: 'x', sample: { ...b.sample }, pair: [a.sample, b.sample] };
  deck.play(x, true);
  deck.select(x);
  await setImmediate();
  assert.equal(jobs.length, 2);
  jobs[1].complete(2);
  await setImmediate();
  assert.equal(starts.length, 0, 'answer ready but other reference pending');
  jobs[0].complete(1);
  await setImmediate();
  assert.equal(state.loading, false);
  assert.equal(starts[0].id, 2);
  deck.play({ ...a, pair: x.pair }, true);
  await setImmediate();
  assert.equal(starts[1].id, 1);
  deck.play(x, true);
  await setImmediate();
  assert.equal(starts[2].id, 2);
  assert.equal(jobs.length, 2);
});

test('A failed worker can be retried', async t => {
  const { deck, jobs, a, starts, state } = fakeRoom(t);
  deck.play(a);
  await setImmediate();
  jobs[0].onerror(new Error('worker unavailable'));
  await setImmediate();
  assert.ok(state.error);
  assert.equal(state.playing, false);
  deck.play(a);
  await setImmediate();
  jobs[1].complete(1);
  await setImmediate();
  assert.equal(state.error, '');
  assert.equal(starts[0].id, 1);
});
