import { test } from 'node:test';
import assert from 'node:assert/strict';
import { profiles, loadArrangement } from '../src/profiles.js';
import { weatherScore, instrumentName, createMusic } from '../src/music.js';
import { layers, standby } from '../src/tuner.js';
import { explainStation, arcPosition, sections } from '../src/explain.js';

const place = {name: 'Tokyo', lat: 35.676, lon: 139.65, tz: 'Asia/Tokyo'};
const signal = (station, id) => station.signals.find(s => s.id === id);
function describe({ w, arrangement, preset = 0, status = 'live', source = 'away', selected = place,
  imperial = false, failed = false, style = 'ambient' }) {
  const weather = {...(w || standby), city: selected.name, lat: selected.lat, lon: selected.lon, style, arrangement};
  return explainStation({weather, score:weatherScore(weather), w, place:selected, reading:{status},
    preset, imperial, bank:{failed}, source});
}

test('all 28 skies explain the actual two voices and seven layer routing across three styles', async () => {
  for(const {id, weather:w} of profiles) {
    const arrangement = await loadArrangement(id);
    for(const style of ['ambient', 'lofi', 'minimal']) {
      const station = describe({w, arrangement, preset:1, style});
      assert.equal(station.authored,true);
      assert.equal(station.lead,'Glass plucks');
      assert.equal(station.reply,instrumentName(arrangement.voice));
      assert.ok(station.reply);
      assert.equal(station.status,'Weather preset');
      assert.ok(signal(station,'condition').insight.includes(station.reply));
      assert.ok(!signal(station,'condition').detail.includes(arrangement.cue));
      assert.deepEqual(new Set(station.signals.map(s=>s.id)),
        new Set(['light','wind','temp','cloud','rain','snow','condition','humidity']));
      assert.deepEqual(new Set(station.signals.flatMap(s=>s.layers)),new Set(layers.map((_,i)=>i)));
      for(const item of station.signals) assert.ok(item.label && item.value && item.effect && (item.detail || item.insight));
    }
  }
});

test('missing reports never expose the synth’s placeholder numbers or claim live weather', () => {
  for(const status of ['loading','offline']){
    const station = describe({w:null, status, source:'fallback'});
    assert.ok(station.signals.every(s=>s.value==='—'));
    assert.doesNotMatch(station.status,/live/i);
    if(status==='offline') assert.match(station.notice,/standby/);
    else assert.match(station.status,/Checking weather/);
  }
});

test('cached weather reports, generated signatures, bank failure and simulations stay distinct', async () => {
  const w = {...profiles[0].weather,time:Date.UTC(2026,6,1,10)};
  const selected = {name:'Kyoto',lat:35.01,lon:135.77,tz:'Asia/Tokyo'};
  const station = describe({w,selected,status:'stale',failed:true});
  assert.equal(station.authored,false);
  assert.match(station.status,/Last reading.*7:00 PM/);
  assert.equal(station.notice,''); // App shows one failure with a retry action.
  assert.equal(station.reply,'Harp');
  const arrangement=await loadArrangement('clear-day');
  const stale = describe({w,selected,status:'stale',arrangement});
  assert.match(stale.status,/Last reading/);
  assert.equal(stale.notice,'');
  const preset = describe({w,selected,status:'stale',arrangement,preset:2});
  assert.doesNotMatch(preset.status,/reading|live|PM/i);
  assert.equal(preset.status,'Weather preset');
  assert.equal(preset.notice,'');
});

test('weather values preserve units, precipitation type and measurement period', async () => {
  const w={...profiles[0].weather,day:0,wind:16.09344,temp:0,interval:3600,rain:25.4,snow:2.54,precip:27};
  const arrangement=await loadArrangement('snow-night');
  const imperial=describe({w,arrangement,imperial:true});
  assert.equal(signal(imperial,'wind').value,'10 mph');
  assert.equal(signal(imperial,'temp').value,'32°F');
  assert.equal(signal(imperial,'rain').value,'1 in');
  assert.equal(signal(imperial,'snow').value,'1 in');
  assert.match(signal(imperial,'rain').detail,/60 min/);
  assert.equal(signal(imperial,'light').value,'Night');
  const metric=describe({w,arrangement});
  assert.equal(signal(metric,'rain').value,'25.4 mm');
  assert.equal(signal(metric,'snow').value,'2.54 cm');
  assert.equal(signal(describe({w:{...w,rain:.001},imperial:true}),'rain').value,'<0.001 in');
});

test('the cycle follows measured bars and rotated sections, rejects stale retunes and wraps after bar 24', () => {
  assert.equal(arcPosition({bar:-1,part:0}),null);
  assert.equal(arcPosition({bar:2,part:0,arrangementId:'cold-day'},'cold-night'),null);
  assert.deepEqual(arcPosition({bar:28,part:3}),{index:4,section:3,pass:2});
  assert.deepEqual(arcPosition({bar:48,part:0}),{index:0,section:0,pass:3});
  const music=createMusic(44100,{...standby,city:'Tokyo'},4242);
  assert.equal(arcPosition(music.meters()),null);
  music.render(new Float32Array(128),new Float32Array(128));
  const start=arcPosition(music.meters());
  assert.deepEqual(start,{index:0,section:0,pass:1});
  assert.equal(sections[start.section][0],'Opening');
});
