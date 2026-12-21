import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {profiles,createLibrary,loadArrangement} from '../src/profiles.js';
import {classifyWeather,cityPhrase,createMusic,weatherScore} from '../src/music.js';
import {stations} from '../src/discovery.js';
import {cleanWeather} from '../src/weather.js';
import {measure} from '../src/loudness.js';
import {createMusic as original} from '../src/legacy.js';

test('integrated loudness is stable across supported sample rates and silence is safe',()=>{
  for(const sr of [44100,48000]){
    const sine=Float32Array.from({length:sr},(_,i)=>.1*Math.sin(2*Math.PI*1000*i/sr));
    assert.ok(Math.abs(measure(sine,sine,sr)+20)<.05);
    sine.fill(0);
    assert.equal(measure(sine,sine,sr),-Infinity);
  }
});

test('all 28 examples have their own arrangement and a valid tempo in each style',async()=>{
  assert.equal(new Set(profiles.map(p=>p.id)).size,28);
  const paths=new Set();
  for (const p of profiles){
    const arrangement=await loadArrangement(p.id);
    assert.equal(classifyWeather(p.weather),p.family);
    assert.equal(arrangement.id,p.family+'-'+(p.weather.day?'day':'night'));
    assert.deepEqual(structuredClone(arrangement),arrangement);
    assert.equal(arrangement.chords.length,8);
    assert.ok(arrangement.answer.length);
    paths.add(JSON.stringify([arrangement.answer,arrangement.chords]));
    for (const style of ['ambient','lofi','minimal']){
      const score=weatherScore({...p.weather,arrangement,style});
      assert.equal(score.family,p.family);
      assert.ok(score.bpm>=45&&score.bpm<=140);
    }
  }
  assert.equal(paths.size,28);
});

test('only Hot night and Night fog add details to the two-bar diagrams',async()=>{
  for (const {id} of profiles) {
    const {voice,answer,cue}=await loadArrangement(id);
    if (id==='hot-night') {
      assert.equal(voice,'organ');
      assert.equal(answer[0][3],1.95);
      assert.equal(cue,'The organ holds the first note for almost two beats.');
    } else if (id==='fog-night') {
      assert.equal(voice,'felt');
      assert.match(cue,/octave lower, a quarter beat later/);
    } else {
      assert.equal(cue,undefined,id);
    }
  }
});

test('simultaneous day and night requests load one module and reject invalid profiles',async()=>{
  const count=[];
  const library=createLibrary(async f=>{
    count.push(f);
    return {day:{id:f+'-day'},night:{id:f+'-night'}};
  });
  await Promise.all(['hot-night','hot-day','hot-night'].map(library.load));
  assert.equal(library.peek('hot-day').id,'hot-day');
  assert.equal(library.peek('wind-day'),undefined);
  await assert.rejects(library.load('unknown'));
  assert.deepEqual(count,['hot']);
});

test('liquid rate, separate showers, snow codes, and old readings classify without extra lookups',()=>{
  const w={...profiles[0].weather,time:Date.now(),rain:1.1,code:61};
  assert.equal(classifyWeather({...w,showers:.7}),'showers');
  assert.equal(classifyWeather({...w,showers:0}),'rain');
  assert.equal(classifyWeather({...w,interval:450}),'downpour');
  assert.equal(classifyWeather({...w,code:85}),'snow');
  assert.equal(classifyWeather({...w,code:96}),'storm');
  assert.equal(cleanWeather({...w,showers:2}),null);
  delete w.showers;
  delete w.hour;
  assert.deepEqual(cleanWeather(w,true),w);
});

test('26 calls are hand-authored and unknown cities get stable place-specific instruments',()=>{
  const keys=new Set(), instruments=new Set(), rhythms=new Set();
  for(const p of stations){
    const phrase=cityPhrase({...p,city:p.name});
    assert.ok(phrase.instrument&&phrase.notes.length>=5);
    instruments.add(phrase.instrument);
    rhythms.add(phrase.ticks.join());
    keys.add(JSON.stringify([phrase.voice,phrase.ticks,phrase.notes]));
  }
  assert.equal(keys.size,26);
  assert.equal(instruments.size,26);
  assert.equal(rhythms.size,26);
  const p={city:'London',lat:42.98,lon:-81.25};
  assert.deepEqual(cityPhrase(p),cityPhrase({...p,style:'lofi',temp:-10}));
  assert.notEqual(cityPhrase(p).id,cityPhrase({...stations[1],city:'London'}).id);
});

function digest(w,make){
  const music=make(44100,{...w,city:'Tokyo',lat:35.68,lon:139.65},12345);
  music.setLevels([1,1,1,1,1,0,0]);
  const l=new Float32Array(128),r=new Float32Array(128),hash=createHash('sha256');
  for(let i=0;i<44100*5;i+=128){music.render(l,r);hash.update(l);hash.update(r);}
  return hash.digest('hex');
}
test('formerly identical fog/overcast and showers/downpour now produce different audio without Air or Drops',async()=>{
  for(const style of ['ambient','lofi','minimal'])for(const day of [0,1])for(const [a,b,rain] of [[45,3,0],[82,65,2]]){
    const w={temp:8,wind:7,cloud:97,humidity:97,day,style,rain,snow:0,precip:rain,interval:900};
    const pair=await Promise.all([a,b].map(async code=>({...w,code,
      arrangement:await loadArrangement(classifyWeather({...w,code})+(day?'-day':'-night'))})));
    assert.equal(digest(pair[0],original),digest(pair[1],original));
    assert.notEqual(digest(pair[0],createMusic),digest(pair[1],createMusic));
  }
});

test('a stalled import releases both skies for retry and a late result cannot replace the retry',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let late;
  const pair = name=>({day:{id:'rain-day',name},night:{id:'rain-night',name}});
  const library=createLibrary(()=>late ? pair('retry') : new Promise(resolve=>{late=resolve;}));
  const pending=Promise.all(['rain-day','rain-night'].map(id=>assert.rejects(library.load(id),/timed out/)));
  t.mock.timers.tick(8000);
  await pending;
  assert.equal(library.peek('rain-day'),undefined);
  assert.equal((await library.load('rain-night')).name,'retry');
  late(pair('old'));
  await Promise.resolve();
  assert.equal(library.peek('rain-day').name,'retry');
});
