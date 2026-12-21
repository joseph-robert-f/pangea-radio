import { useLayoutEffect, useMemo, useRef } from 'react';
import { cityPhrase, chordRoot } from './music.js';
import './scope.css';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const gold = '#ffe575', ice = '#50edf5', mint = '#8dffbd';

// The resting screen shows two bars of written music in beats. During
// playback we use only the timestamped notes emitted by the synthesizer.
function writtenScore(city, lat, lon, arrangement, transpose) {
  const notes = [];
  if (city) {
    const phrase = cityPhrase({ city, lat, lon });
    phrase.notes.forEach((pitch, i) => {
      const start = phrase.ticks[i];
      const next = phrase.ticks[i + 1] ?? 28;
      notes.push({ layer: 2, pitch: pitch + transpose, time: start / 4, duration: (next - start) / 4 });
    });
  }
  for (const [tick, pitch, , duration] of arrangement?.answer || []) {
    notes.push({ layer: 3, pitch: pitch + transpose, time: tick / 4, duration });
  }

  const pitches = notes.map(n => n.pitch);
  const lo = pitches.length ? Math.min(...pitches) : 54;
  const hi = pitches.length ? Math.max(...pitches) : 78;
  const center = (lo + hi) / 2;
  const span = Math.max(15, hi - lo);
  const low = center - span / 2, high = center + span / 2;

  // Keep the principal voices legible on short screens. The octaves
  // outside their written range compress into the upper and lower margins.
  function position(pitch) {
    if (pitch < low) return .78 + .19 * (1 - Math.exp((pitch - low) / 16));
    if (pitch > high) return .14 - .12 * (1 - Math.exp((high - pitch) / 8));
    return .14 + .64 * (high - pitch) / span;
  }

  if (arrangement?.chords?.length >= 2) {
    for (const [tick, interval] of [[0, 0], [16, 0], ...(arrangement.bass || [])]) {
      let pitch = chordRoot(arrangement.chords[tick < 16 ? 0 : 1]) + transpose + interval;
      if (pitch < 29) pitch += 12;
      if (pitch > 54) pitch -= 12;
      notes.push({ layer: 1, pitch, time: tick / 4, duration: tick % 16 ? .36 : .94 });
    }
  }
  return { notes, position };
}

// Cache the glass, pitch graduations and glow falloffs. No per-note
// canvas shadow filters or screen-sized allocations on animation frames.
function surface(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function bloom(rgb) {
  const sprite = surface(96, 64);
  const ctx = sprite.getContext('2d');
  ctx.scale(48, 32);
  const falloff = ctx.createRadialGradient(1, 1, 0, 1, 1, 1);
  for (const [r, a] of [[0, .98], [.24, .64], [.57, .19], [1, 0]]) {
    falloff.addColorStop(r, 'rgba(' + rgb + ',' + a + ')');
  }
  ctx.fillStyle = falloff;
  ctx.fillRect(0, 0, 2, 2);
  return sprite;
}

function makeDisplay(canvas, ctx, width, height, pattern, performanceView, tempo) {
  const ratio = clamp(window.devicePixelRatio || 1, 1, 2.5);
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  const glass = surface(canvas.width, canvas.height);
  const g = glass.getContext('2d');
  for (const pen of [ctx, g]) pen.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);

  const pad = clamp(width * .026, 9, 28);
  const top = clamp(height * .063, 7, 16);
  const field = height - 2 * top;
  const noteH = clamp(Math.round(field / 17), 4, performanceView ? 16 : 11);
  const row = pitch => top + field * pattern.position(pitch);
  const left = pad + 3, right = width - pad - 3;
  const glow = [bloom('86,255,169'), null, bloom('255,205,64'), bloom('40,227,252')];

  g.fillStyle = '#041512';
  g.fillRect(0, 0, width, height);
  g.save();
  g.scale(width, height);
  const tint = g.createRadialGradient(.45, .28, 0, .45, .28, .73);
  tint.addColorStop(0, '#11382c');
  tint.addColorStop(.65, '#09291f');
  tint.addColorStop(1, '#041512');
  g.fillStyle = tint;
  g.fillRect(0, 0, 1, 1);
  g.restore();

  // The longer ticks indicate C. At larger sizes the short ticks resolve
  // to individual semitones, like the comb along the edge of a piano roll.
  let last = -10;
  for (let pitch = 108; pitch >= 24; pitch--) {
    const y = Math.round(row(pitch));
    const octave = pitch % 12 === 0;
    if (y - last < 2.6 && !octave) continue;
    last = y;
    const major = octave || pitch % 12 === 7;
    const tick = octave ? pad * .78 : major ? pad * .5 : pad * .29;
    g.fillStyle = octave ? '#76c9a1' : major ? '#499672' : '#2a634e';
    g.fillRect(0, y, tick, 1);
    g.fillRect(width - tick, y, tick, 1);
    g.fillStyle = octave ? '#7effbc28' : major ? '#7effbc18' : '#7effbc0b';
    g.fillRect(pad, y, width - 2 * pad, 1);
  }
  g.fillStyle = '#60dc9b4d';
  g.fillRect(0, top - 2, width, 1);
  g.fillRect(0, height - top + 1, width, 1);

  function gridLine(position, tick) {
    const x = Math.round(position);
    if (x < pad - 2 || x > width - pad + 2) return;
    const bar = tick === 0, beat = tick % 4 === 0;
    const length = (top - 2) * (bar ? 1 : beat ? .76 : tick % 2 ? .27 : .45);
    ctx.fillStyle = bar ? '#a2ffbd' : beat ? '#6fda9c' : '#458d6b';
    ctx.fillRect(x, 0, bar ? 2 : 1, length);
    ctx.fillRect(x, height - length, bar ? 2 : 1, length);
    ctx.fillStyle = bar ? '#8dfbad55' : beat ? '#8dfbad2a' : '#8dfbad0c';
    ctx.fillRect(x, top - 1, 1, field + 2);
    if (beat) {
      ctx.fillStyle = bar ? '#a0efb9ac' : '#86dfac70';
      for (let y = 1; y < 4; y++) {
        const py = Math.round(top + field * y / 4);
        ctx.fillRect(x - 2, py, 5, 1);
        ctx.fillRect(x, py - 2, 1, 5);
      }
    }
  }

  function note(layer, x, pitch, length, power, hit, cursor) {
    const lead = layer === 2;
    const h = lead ? noteH : noteH + 1;
    const y = Math.round(row(pitch) + (lead ? -.22 : .22) * h - h / 2);
    const w = Math.max(4, length - clamp(length * .1, 1.4, 4));
    const color = lead ? gold : ice;
    const lamp = glow[layer];
    const spread = h * 3;
    ctx.globalAlpha = power * .38;
    ctx.drawImage(lamp, x - spread, y - spread, w + 2 * spread, h + 2 * spread);
    ctx.globalAlpha = power * (lead ? .73 : .54);
    ctx.drawImage(lamp, x - h, y - h, w + 2 * h, 3 * h);
    ctx.fillStyle = color;
    ctx.globalAlpha = power * (lead ? .97 : .36);
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = power;
    if (!lead) {
      // A hollow cyan rail keeps the reply recognizable without color.
      const edge = h >= 8 ? 1.6 : 1;
      ctx.fillRect(x, y, w, edge);
      ctx.fillRect(x, y + h - edge, w, edge);
      ctx.fillRect(x + w - edge, y, edge, h);
    }
    ctx.fillStyle = lead ? '#fffacf' : '#aeffff';
    ctx.fillRect(x, y, Math.min(w, Math.ceil(h * .37)), h);
    ctx.fillRect(x, y, w, 1);
    if (hit > 0) {
      const at = Math.min(x + w, cursor);
      ctx.globalAlpha = hit * power;
      ctx.drawImage(lamp, at - h * 3.5, y - h * 3, h * 7, h * 7);
      ctx.fillStyle = '#fff';
      ctx.fillRect(at - 1, y - 1, 2, h + 2);
    }
  }

  function beam(x, active) {
    ctx.globalAlpha = active ? .38 : .14;
    const spread = Math.max(12, height * .11);
    ctx.drawImage(glow[0], x - spread * 2, -height * .4, spread * 4, height * 1.8);
    ctx.globalAlpha = active ? .9 : .6;
    ctx.fillStyle = active ? '#eaffed' : mint;
    ctx.fillRect(x - .7, 0, 1.4, height);
    ctx.globalAlpha = 1;
    ctx.fillStyle = mint;
    for (const sign of [1, -1]) {
      const y = sign === 1 ? 0 : height;
      ctx.beginPath();
      ctx.moveTo(x - top * .72, y);
      ctx.lineTo(x + top * .72, y);
      ctx.lineTo(x, y + sign * top);
      ctx.fill();
    }
  }

  let lastTime = 0, lastFrame = 0;
  return (radio, bpm, now, reduce) => {
    const live = radio.playing;
    const running = live && !radio.muted && radio.levels?.some(Boolean) !== false;
    const packet = running && radio.eventRef?.current;
    const events = live ? packet?.events || [] : pattern.notes;
    // Both the beam and the attacks use the same output clock. Limit
    // extrapolation so a suspended graph also stops the score.
    const age = packet ? clamp((now - packet.stamp) / 1000, 0, .15) : 0;
    const target = packet?.time ? Math.max(0, packet.time + age - (packet.delay ?? .09)) : 0;
    // Absorb small differences in message delivery time without letting
    // the head jump backwards. Large gaps snap to the new audio clock.
    const elapsed = lastFrame ? (now - lastFrame) / 1000 : 0;
    const predicted = lastTime + elapsed;
    const time = !reduce && age < .15 && Math.abs(predicted - target) < .06 && target > 0
      ? Math.max(lastTime, predicted + .14 * (target - predicted)) : target;
    lastTime = time;
    lastFrame = now;
    const beats = packet?.beats || [];
    // Zoom is independent of the actual positions of the grid lines.
    // Ease toward two bars using the last eight measured sixteenths.
    // Retunes, view changes and resizes retain the previous zoom.
    if (!live) tempo.current = 0;
    if (running) {
      const last = beats.length - 1, first = Math.max(0, last - 8);
      const measured = last > 0 ? 4 * (beats[last].time - beats[first].time) / (last - first)
        : 60 / (radio.bpm || bpm);
      const targetBeat = clamp(measured, .4, 1.5);
      const dt = clamp(elapsed, 0, .9);
      const step = (targetBeat - tempo.current) * (1 - Math.exp(-dt / 1.5));
      tempo.current = tempo.current ? tempo.current + clamp(step, -.11 * dt, .11 * dt) : targetBeat;
    }
    const secondsPerBeat = live ? tempo.current || 1 : 1;
    const span = (right - left) * (live ? .945 : 1);
    const scale = span / (8 * secondsPerBeat);
    // Bar zero may start well after the audio context did. Once it leaves
    // the twelve-second history the display is already fully scrolling.
    const start = beats[0]?.bar === 0 && beats[0].tick === 0 ? beats[0].time : 0;
    const cursor = left + clamp((time - start) * scale, 0, span);
    const origin = cursor - time * scale;
    ctx.globalAlpha = 1;
    ctx.drawImage(glass, 0, 0, width, height);
    if (!live) {
      for (let i = 0; i <= 32; i++) gridLine(left + i * span / 32, i % 16);
    } else {
      // Map each actual advance through exactly the same clock as notes.
      // The grid bends with tempo changes instead of extrapolating the BPM.
      for (const beat of beats) {
        if (beat.time >= time - 12) gridLine(origin + beat.time * scale, beat.tick);
      }
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(pad - 2, top - 1, width - 2 * pad + 4, field + 2);
    ctx.clip();
    // Draw chord and bass accents first. Air and noise have no melodic
    // pitch, so their activity belongs on the external channel meters.
    for (const group of [0, 2, 3]) {
      for (const event of events) {
        const { layer, duration, pitch } = event;
        if ((group === 0 ? layer !== 0 && layer !== 1 : group !== layer)) continue;
        if (live && (radio.muted || event.time > time || event.time < time - 12)) continue;
        const on = radio.levels?.[layer] !== 0 && (radio.solo == null || radio.solo === layer);
        if (!on && live) continue;
        const x = origin + event.time * scale;
        const len = duration * scale;
        if (x + len < pad || x > width - pad) continue;
        const beatsAgo = (time - event.time) / secondsPerBeat;
        const power = !on ? .16 : live ? 1 - .56 * clamp((beatsAgo - 2) / 6, 0, 1) : 1;
        if (group === 0) {
          const y = Math.round(row(pitch));
          const h = Math.max(2, noteH * .35);
          ctx.globalAlpha = power * (layer === 1 ? .74 : .36);
          ctx.fillStyle = mint;
          ctx.fillRect(x, y, Math.max(3, len - 2), h);
          ctx.fillRect(x, y - 1, 2, h + 2);
        } else {
          const hit = live && !reduce ? clamp(1 - (time - event.time) / .28, 0, 1) : 0;
          note(layer, x, pitch, len, power, hit, cursor);
        }
      }
    }
    ctx.restore();
    beam(cursor, running);
  };
}

export default function ScoreCanvas({ radio, weather, score, view }) {
  const ref = useRef(null);
  const latest = useRef(radio);
  const tempo = useRef(0);
  const { city, lat, lon, arrangement } = weather || {};
  const transpose = score?.transpose || 0;
  const pattern = useMemo(() => writtenScore(city, lat, lon, arrangement, transpose),
    [city, lat, lon, arrangement, transpose]);
  const playing = !!radio.playing;
  const muted = radio.muted || radio.levels?.some(Boolean) === false;
  const bpm = score?.bpm || 80;
  useLayoutEffect(() => { latest.current = radio; });

  useLayoutEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let draw, frame, timer, visible = true;
    function paint() {
      if (!visible || document.hidden || !draw) return;
      draw(latest.current, bpm, performance.now(), motion.matches);
      if (playing && !muted) {
        if (motion.matches) timer = setTimeout(paint, 900);
        else frame = requestAnimationFrame(paint);
      }
    }
    function sync() {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      paint();
    }
    function resize() {
      const { width, height } = canvas.getBoundingClientRect();
      draw = width > 0 && height > 0 && makeDisplay(canvas, ctx, width, height, pattern, view === 'performance', tempo);
      sync();
    }
    const resizeObserver = new ResizeObserver(resize);
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
    resizeObserver.observe(canvas);
    observer.observe(canvas);
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('resize', resize);
    resize();
    return () => {
      observer.disconnect();
      resizeObserver.disconnect();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('resize', resize);
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [pattern, bpm, playing, view, radio.solo, radio.levels, muted]);

  const label = !playing ? 'Score preview' : muted ? 'Score muted' : 'Live score';
  return <div className="pa-score-scope">
    <canvas ref={ref} role="img" aria-label={label + (city ? ' for ' + city : '') +
      '. Filled bars show the city melody. Outlined bars show the weather instrument.'}/>
  </div>;
}
