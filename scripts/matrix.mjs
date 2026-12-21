// Offline coverage of the same DSP, block size and arrangement imports as
// the live player. Run "node scripts/matrix.mjs --json" for per-render data.
// No audio files, API requests or user settings are required.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createMusic, weatherScore } from '../src/music.js';
import { profiles, loadArrangement } from '../src/profiles.js';
import { stations } from '../src/discovery.js';

const styles = ['ambient', 'lofi', 'minimal'];
const seed = 0x50414e47;
const rate = 48000;
const seconds = 5;
const frames = rate * seconds;
const block = 128;
const threshold = {
  peak: 0.98, minDb: -55, maxSilence: 0.30, maxDC: 0.005, reviewJump: 0.25
};

assert.equal(frames % block, 0);
assert.equal(new Set(profiles.map(p => p.id)).size, 28);
assert.equal(new Set(stations.map(p => p.name)).size, 26);

function render(profile, arrangement, city, style) {
  const input = {
    ...profile.weather, city: city.name, lat: city.lat, lon: city.lon, style, arrangement
  };
  const engine = createMusic(rate, input, seed);
  const l = new Float32Array(block), r = new Float32Array(block);
  const hash = createHash('sha256');
  let peak = 0, sumL = 0, sumR = 0, powerL = 0, powerR = 0;
  let edge = 0, jump = 0, jumpAt = 0, jumpCount = 0, lastL = 0, lastR = 0;
  let invalid = 0, clips = 0, silent = 0, maxSilent = 0, count = 0;
  for (let offset = 0; offset < frames; offset += block) {
    // A short write must not recycle the previous block as valid audio.
    l.fill(NaN); r.fill(NaN);
    engine.render(l, r);
    hash.update(l).update(r);
    for (let i = 0; i < block; i++) {
      const a = l[i], b = r[i];
      if (!Number.isFinite(a) || !Number.isFinite(b)) { invalid++; continue; }
      count++;
      const value = Math.max(Math.abs(a), Math.abs(b));
      peak = Math.max(peak, value);
      if (value >= 1) clips++;
      silent = value < 1e-6 ? silent + 1 : 0;
      maxSilent = Math.max(maxSilent, silent);
      sumL += a; sumR += b;
      powerL += a*a; powerR += b*b;
      const step = Math.max(Math.abs(a-lastL), Math.abs(b-lastR));
      if (step > jump) { jump = step; jumpAt = offset + i; }
      if (step > threshold.reviewJump) jumpCount++;
      if (i === 0 && offset) edge = Math.max(edge, step);
      lastL = a; lastR = b;
    }
  }
  const dc = Math.max(Math.abs(sumL), Math.abs(sumR)) / frames;
  const db = x => 10 * Math.log10(Math.max(x, 1e-20));
  const rmsDb = db((powerL + powerR) / (2 * frames));
  const quietChannelDb = db(Math.min(powerL, powerR) / frames);
  const silence = maxSilent / rate;
  const failed = [], review = [];
  if (count !== frames) failed.push('duration');
  if (invalid) failed.push('nonfinite');
  if (clips) failed.push('clipped');
  if (peak >= threshold.peak) failed.push('headroom');
  if (quietChannelDb < threshold.minDb) failed.push('low level');
  if (silence > threshold.maxSilence) failed.push('silence');
  if (dc > threshold.maxDC) failed.push('DC offset');
  if (jumpCount) review.push('abrupt sample change');
  const score = weatherScore(input);
  if (score.family !== profile.family || score.day !== profile.day || score.style !== style)
    failed.push('profile mismatch');
  return {
    id: profile.id, city: city.name, style, frames: count, peak, rmsDb, quietChannelDb, dc,
    jump, jumpAt, jumpCount, edge, silence, invalid, clips, sha256: hash.digest('hex'), failed, review
  };
}

async function work(index, workers) {
  const rows = [];
  for (const profile of profiles) {
    const arrangement = await loadArrangement(profile.id);
    assert.equal(arrangement.id, profile.id);
    assert.deepEqual(structuredClone(arrangement), arrangement);
    for (let i = index; i < stations.length; i += workers) {
      for (const style of styles) rows.push(render(profile, arrangement, stations[i], style));
    }
  }
  return rows;
}

function start(index, workers) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { index, workers } });
    let result;
    worker.once('message', rows => { result = rows; });
    worker.once('error', reject);
    worker.once('exit', code => {
      if (code || !result) reject(new Error('Incomplete render from worker ' + index));
      else resolve(result);
    });
  });
}

function summarize(rows) {
  // Identical PCM is a definite collision. Distinct hashes alone do not
  // establish audible differences, which are checked in the listening reels.
  const unique = new Map();
  for (const row of rows) {
    const match = unique.get(row.sha256);
    if (match) {
      row.failed.push(`matches ${match.city} / ${match.id} / ${match.style}`);
    } else {
      unique.set(row.sha256, row);
    }
  }
  const worst = (metric, sign = 1) => {
    const row = rows.reduce((a, b) => sign * a[metric] > sign * b[metric] ? a : b);
    return { value: Number(row[metric].toFixed(7)), city: row.city, profile: row.id, style: row.style };
  };
  return {
    distinctRenders: unique.size,
    peak: worst('peak'), minRmsDb: worst('rmsDb', -1), maxRmsDb: worst('rmsDb'),
    quietestChannelDb: worst('quietChannelDb', -1), maxDC: worst('dc'), maxJump: worst('jump'),
    maxBlockBoundaryJump: worst('edge'), longestSilenceSeconds: worst('silence'),
    nonfiniteFrames: rows.reduce((n, r) => n + r.invalid, 0),
    clippedFrames: rows.reduce((n, r) => n + r.clips, 0),
    failures: rows.filter(r => r.failed.length).length,
    flaggedRenders: rows.filter(r => r.review.length).length,
    flaggedJumps: rows.reduce((n, r) => n + r.jumpCount, 0)
  };
}

if (isMainThread) {
  const startTime = performance.now();
  const workers = 4;
  const rows = (await Promise.all(Array.from({ length: workers }, (_, i) => start(i, workers)))).flat();
  assert.equal(rows.length, 2184);
  assert.equal(new Set(rows.map(r => [r.id, r.city, r.style].join('|'))).size, 2184);
  const summary = summarize(rows);
  const run = {
    combinations: rows.length, stereoFrames: rows.reduce((n, r) => n + r.frames, 0),
    rate, seconds, block, workers, seed, threshold,
    runtimeSeconds: +((performance.now() - startTime) / 1000).toFixed(2)
  };
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ run, summary, rows }));
  } else {
    console.log(run, summary);
    const anomalies = rows.filter(r => r.failed.length || r.review.length);
    if (anomalies.length > 0) {
      console.table(anomalies.sort((a, b) => b.jump - a.jump).slice(0, 10));
      console.log('Run with --json to inspect every measurement.');
    }
  }
  if (summary.failures) process.exitCode = 1;
} else {
  parentPort.postMessage(await work(workerData.index, workerData.workers));
}
