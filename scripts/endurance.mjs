// Run with: node scripts/endurance.mjs
// Optional argument: path for a stereo WAV of the last seven seconds of each
// 48 kHz scene. No location lookup, weather request, or audio device required.
import {writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {createMusic} from '../src/music.js';
import {loadArrangement, profiles} from '../src/profiles.js';

const seed = 762023;
const styles = ['ambient','lofi','minimal'];
// Resolve the authored calls by name, keeping this check independent of
// React, browser APIs, IP lookup and the UI's station ordering.
const cities = [
  'Tokyo','London','New York','Reykjavík','Cape Town','Singapore','Rio de Janeiro',
  'Paris','Sydney','Honolulu','Anchorage','Vancouver','Los Angeles','Mexico City',
  'Bogotá','Manaus','Buenos Aires','Dakar','Cairo','Nairobi','Istanbul','Mumbai',
  'Bangkok','Yakutsk','Beijing','Auckland',
];
const scenes = [
  ['Tokyo','clear-day','ambient'],
  ['Reykjavík','fog-night','lofi'],
  ['Cairo','downpour-day','minimal'],
];
const secondsPerScene = 400;
const switches = 480;
const previewSeconds = 7;
const previewPath = process.argv[2];
const sounds = new Map(await Promise.all(profiles.map(async p =>
  [p.id, {...p.weather, arrangement:await loadArrangement(p.id)}]
)));

function tuning([city,id,style]) {
  return {...sounds.get(id), city, style};
}

const db = n => +(20*Math.log10(n)).toFixed(3);
const precision = n => +n.toFixed(7);
const capacity = 128;
const stereo = [new Float32Array(capacity),new Float32Array(capacity)];
const samples = [];
const failures = [];

function run(rate, rapid) {
  const start = performance.now();
  // Keep a single unbroken synthesis and effects graph for the full run.
  const duration = rapid ? 60 : secondsPerScene * scenes.length;
  const engine = createMusic(rate,tuning(scenes[0]),seed);
  const changes = rapid ? switches : scenes.length;
  const rows = [];
  let left = 0, right = 0, total = 0, remaining = rate/10, shortPower = 0;
  for (let i=0; i<changes; i++) {
    const params = rapid ? [cities[(7*i)%cities.length], profiles[(9*i)%profiles.length].id, styles[i%3]] : scenes[i];
    if (i) engine.setWeather(tuning(params));
    const end = Math.round((i+1)*rate*duration/changes);
    if (!rapid || !i) rows.push({
      scene:rapid ? 'Rapid tuning' : params.join(' / '),
      peak:0, energy:0, frames:0, dcL:0, dcR:0, maxStep:0, maxBlockStep:0,
      min100:Infinity, max100:0, clips:0, quiet100:0, spikes:0, voices:0,
    });
    const row = rows.at(-1);
    // Keep the normal render quantum even when a switch lands inside a block.
    // Clip only the last block of the entire take to its exact duration.
    while (total<end) {
      const count = Math.min(capacity,rate*duration-total);
      const [l,r] = count===capacity ? stereo : stereo.map(s=>s.subarray(0,count));
      engine.render(l,r);
      row.voices = Math.max(row.voices,engine.meters().voices);
      for (let j=0;j<count;j++,total++) {
        const a=l[j], b=r[j];
        if (!Number.isFinite(a) || !Number.isFinite(b)) throw Error('Invalid signal at sample '+total);
        const step=Math.max(Math.abs(a-left),Math.abs(b-right));
        if (!j) row.maxBlockStep=Math.max(row.maxBlockStep,step);
        row.maxStep=Math.max(row.maxStep,step);
        if (step>=.25) row.spikes++;
        left=a; right=b;
        const peak=Math.max(Math.abs(a),Math.abs(b));
        if (peak>=1) row.clips++;
        row.peak=Math.max(row.peak,peak);
        const power=(a*a+b*b)/2;
        row.energy+=power;
        row.dcL+=a;
        row.dcR+=b;
        row.frames++;
        shortPower+=power;
        if (!--remaining) {
          remaining=rate/10;
          const rms=Math.sqrt(shortPower/remaining);
          row.min100=Math.min(row.min100,rms);
          row.max100=Math.max(row.max100,rms);
          if (rms<.001) row.quiet100++;
          shortPower=0;
        }
        if (previewPath && !rapid && rate===48000 && total>=end-rate*previewSeconds) {
          const edge=Math.min(1,(end-total)/480,(total-end+rate*previewSeconds)/480);
          samples.push(a*edge,b*edge);
        }
      }
    }
  }
  const results=rows.map(row=>{
    const dc=Math.max(Math.abs(row.dcL),Math.abs(row.dcR))/row.frames;
    if (row.quiet100 || row.clips || row.spikes || dc>.001) failures.push([rate,row.scene]);
    return {
      scene:row.scene, peak:precision(row.peak), peakDbfs:db(row.peak),
      rmsDbfs:db(Math.sqrt(row.energy/row.frames)),
      min100msDbfs:db(row.min100), max100msDbfs:db(row.max100),
      dc:precision(dc), maxStep:precision(row.maxStep), maxBlockStep:precision(row.maxBlockStep),
      voices:row.voices, clips:row.clips, quiet100ms:row.quiet100, spikes:row.spikes,
    };
  });
  console.log(JSON.stringify({rate, duration, seed, changes:changes-1, frames:total,
    wallSeconds:+((performance.now()-start)/1000).toFixed(2), results},null,2));
}

for (const rate of [48000,44100]) {
  run(rate,false);
  run(rate,true);
}
if (previewPath) {
  const bytes=Buffer.alloc(44+samples.length*2);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length-8,4); bytes.write('WAVEfmt ',8);
  bytes.writeUInt32LE(16,16); bytes.writeUInt16LE(1,20); bytes.writeUInt16LE(2,22);
  bytes.writeUInt32LE(48000,24); bytes.writeUInt32LE(192000,28);
  bytes.writeUInt16LE(4,32); bytes.writeUInt16LE(16,34); bytes.write('data',36);
  bytes.writeUInt32LE(bytes.length-44,40);
  for (let i=0;i<samples.length;i++) bytes.writeInt16LE(Math.round(samples[i]*32767),44+2*i);
  writeFileSync(previewPath,bytes);
}
if (failures.length) throw Error('Signal bounds exceeded in '+JSON.stringify(failures));
