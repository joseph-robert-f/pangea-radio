import { useLayoutEffect, useRef, useState } from 'react';
import { loadArrangement } from './profiles.js';

const duration = 14;
const cacheLimit = 6;
const fade = .085;

export function createDeck(update) {
  let context, analyser, gain, source, current, pending, lastClip;
  let volume = .72, offset = 0, playing = false, disposed = false, loading = false;
  let generation = 0;
  const cache = new Map(), jobs = new Map();

  // Only the requested performance (both sides for a blind round) is synthesized.
  // Superseded jobs stop immediately even if their worker is inside render().
  function clip(sample) {
    const { key, city, profile, style, original, levels, seed } = sample;
    if (cache.has(key)) {
      const found = cache.get(key);
      cache.delete(key);
      cache.set(key, found);
      return Promise.resolve(found);
    }
    if (jobs.has(key)) return jobs.get(key).promise;
    const job = {};
    job.promise = new Promise((resolve, reject) => {
      job.cancel = () => { job.worker?.terminate(); reject(new Error('Superseded')); };
      Promise.resolve(original ? null : loadArrangement(profile.id)).then(arrangement => {
        if (disposed || jobs.get(key) !== job) return;
        const worker = job.worker = new Worker(new URL('./room-worker.js', import.meta.url), { type: 'module' });
        worker.onerror = reject;
        worker.onmessage = ({ data }) => {
          if (data.error) return reject(new Error('Render failed'));
          if (jobs.get(key) !== job) return;
          cache.set(key, data);
          if (cache.size > cacheLimit) cache.delete(cache.keys().next().value);
          resolve(data);
        };
        const weather = { ...profile.weather, day: profile.day, city: city.name, lat: city.lat, lon: city.lon, style };
        if (!original) weather.arrangement = arrangement;
        worker.postMessage({ weather, original, levels, seed });
      }).catch(reject);
    }).finally(() => {
      job.worker?.terminate();
      if (jobs.get(key) === job) jobs.delete(key);
    });
    jobs.set(key, job);
    return job.promise;
  }

  function position() {
    return source ? Math.min(duration, Math.max(0, context.currentTime - source.start)) : offset;
  }

  function stop() {
    if (!source) return;
    const now = context.currentTime;
    const { node, trim, started } = source;
    node.onended = () => { node.disconnect(); trim.disconnect(); };
    trim.gain.cancelScheduledValues(now);
    trim.gain.setValueAtTime(Math.min(1, Math.max(0, (now - started) / fade)), now);
    trim.gain.linearRampToValueAtTime(0, now + fade);
    node.stop(now + fade);
    source = null;
  }

  function fail() {
    ++generation;
    playing = loading = false;
    stop();
    pending = null;
    current = null;
    offset = 0;
    update({ playing, loading, error: 'Could not play this take. Press Play to retry.' });
  }

  function begin() {
    if (!context || !playing || !lastClip || loading) return;
    const { left, right, rate } = lastClip;
    if (!lastClip.buffer) {
      const buffer = context.createBuffer(2, left.length, rate);
      buffer.copyToChannel(left, 0);
      buffer.copyToChannel(right, 1);
      lastClip.buffer = buffer;
      delete lastClip.left;
      delete lastClip.right;
    }
    const node = context.createBufferSource();
    node.buffer = lastClip.buffer;
    const trim = context.createGain();
    node.connect(trim).connect(analyser);
    const now = context.currentTime;
    trim.gain.setValueAtTime(0, now);
    trim.gain.linearRampToValueAtTime(1, now + fade);
    stop();
    if (offset >= duration) offset = 0;
    node.start(now, offset);
    source = { node, trim, started: now, start: now - offset };
    update({ elapsed: offset });
    node.onended = () => {
      node.disconnect();
      trim.disconnect();
      if (source?.node !== node || disposed) return;
      source = null;
      offset = 0;
      if (!loading) {
        playing = false;
        update({ playing, elapsed: duration });
      }
    };
  }

  function select(request, restart = false) {
    if (disposed) return;
    const { sample, pair } = request;
    const id = request.id;
    if (restart) offset = 0;
    if (pending === id) return;
    if (current === id && !pending) {
      if (playing && (restart || !source)) begin();
      return;
    }
    const token = ++generation;
    const needed = pair || [sample];
    for (const [key, job] of jobs) {
      if (!needed.some(item => item.key === key)) {
        jobs.delete(key);
        job.cancel();
      }
    }
    loading = true;
    offset = 0;
    pending = id;
    update({ loading, error: '', silent: false, elapsed: 0 });
    // Wait for BOTH references before the first blind playback. Otherwise a
    // cached side could give the answer away through its shorter load time.
    Promise.all(needed.map(clip)).then(results => {
      if (disposed || token !== generation) return;
      lastClip = results[needed.findIndex(item => item.key === sample.key)];
      pending = null;
      current = id;
      loading = false;
      update({ loading, silent: lastClip.silent, level: lastClip.level });
      begin();
    }).catch(() => {
      if (!disposed && token === generation) fail();
    });
  }

  function play(request, restart = false) {
    try {
      // The unlock must happen inside the tap, before waiting for the worker.
      if (!context) {
        context = new (window.AudioContext || window.webkitAudioContext)();
        gain = context.createGain();
        gain.gain.value = volume;
        analyser = context.createAnalyser();
        analyser.fftSize = 2048;
        analyser.connect(gain).connect(context.destination);
        update({ analyser });
      }
      context.resume().catch(() => { if (!disposed && playing) fail(); });
      playing = true;
      update({ playing, error: '' });
      select(request, restart);
    } catch { fail(); }
  }

  function pause() {
    if (!loading) offset = position();
    playing = false;
    stop();
    update({ playing, elapsed: offset });
  }

  const timer = setInterval(() => {
    if (playing && source && !loading) update({ elapsed: position() });
  }, 100);
  return {
    play, pause, select,
    volume(value) {
      volume = value;
      if (gain) gain.gain.setTargetAtTime(value, context.currentTime, .018);
      update({ volume });
    },
    dispose() {
      disposed = true;
      clearInterval(timer);
      jobs.forEach(job => job.cancel());
      jobs.clear();
      stop();
      context?.close().catch(() => {});
    },
  };
}

export function useRoomAudio(request) {
  const ref = useRef(null);
  const [state, setState] = useState({ loading: true, playing: false, elapsed: 0, volume: .72 });
  useLayoutEffect(() => {
    const deck = createDeck(next => setState(old => ({ ...old, ...next })));
    ref.current = deck;
    return () => { ref.current = null; deck.dispose(); };
  }, []);
  useLayoutEffect(() => { ref.current.select(request); }, [request]);
  return {
    ...state,
    toggle: () => state.playing ? ref.current.pause() : ref.current.play(request),
    hear: next => ref.current.play(next, true),
    setVolume: value => ref.current.volume(value),
  };
}
