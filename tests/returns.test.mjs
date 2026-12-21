import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cityPhrase, planDuet} from '../src/music.js';
import {loadArrangement, profiles} from '../src/profiles.js';
import {stations} from '../src/discovery.js';

test('later cycles protect written openings, weather solos and quiet sections across the catalog', async()=>{
  for (const {id,weather} of profiles) {
    const score=await loadArrangement(id);
    for(const place of stations) {
      const city=cityPhrase({...place,city:place.name});
      const plan=(bar,part)=>planDuet(city,score,bar,part,false,1,!!weather.snow);
      const {lead}=plan(48,0);
      assert.deepEqual(plan(48,0),plan(0,0));
      assert.deepEqual(lead.map(e=>e.t),city.ticks);
      assert.deepEqual(lead.map(e=>e.pitch),city.notes);
      for(const bar of [4,10,16,22]){
        const part=bar>>2;
        assert.deepEqual(plan(bar+24,part),plan(bar,part));
        const {lead,reply,fills,echo}=plan(bar+24,part);
        assert.equal(lead.length+fills.length+echo.length,0);
        assert.ok(reply.length>0);
      }
      assert.deepEqual(plan(32,2),plan(8,2));
    }
  }
});

test('city endings vary without rushing the following weather entrance',async()=>{
  for(const [name,id] of [['Tokyo','drizzle-day'],['London','rain-day'],['Singapore','clouds-night']]){
    const station=stations.find(p=>p.name===name);
    const city=cityPhrase({...station,city:name}),score=await loadArrangement(id);
    const endings=new Set();
    for(let bar=14;bar<24*5;bar+=24){
      const {lead,reply,fills}=planDuet(city,score,bar,3,false,1);
      endings.add(lead.at(-1).pitch);
      assert.ok(reply[0].t-lead.at(-1).t>=3);
      for(const fill of fills){
        for(const e of lead)assert.ok(Math.abs(fill.t-e.t)>=2);
      }
    }
    assert.ok(endings.size>1,name);
  }
});

test('worklet sends the city attack before the next ordinary meter update',async t=>{
  const packets=[];
  let Worklet;
  const globals={currentFrame:48000,sampleRate:48000,AudioWorkletProcessor:class {
    port={postMessage:data=>packets.push(data)};
  },registerProcessor:(_,Ctor)=>{Worklet=Ctor;}};
  for(const [key,value] of Object.entries(globals)){
    const original=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
    t.after(()=>{if(original)Object.defineProperty(globalThis,key,original);else delete globalThis[key];});
  }
  await import('../src/music.js?score-packets');
  const weather={...profiles[0].weather,city:'London',lat:51.51,lon:-.13,arrangement:await loadArrangement('clear-day')};
  const proc=new Worklet({processorOptions:{weather,levels:Array(7).fill(1),seed:311}});
  const channels=[new Float32Array(128),new Float32Array(128)];
  for(let i=0;i<32;i++){
    proc.process([], [channels]);
    globalThis.currentFrame+=128;
  }
  const attack=packets.find(p=>p.events.some(e=>e.layer===2));
  assert.ok(attack.scoreOnly);
  const note=attack.events.find(e=>e.layer===2);
  assert.ok(attack.time-note.time<=128/48000);
  assert.ok(Math.abs(attack.contextEnd-attack.time-1)<1e-6);
  assert.equal(packets.flatMap(p=>p.events).filter(e=>e.layer===2).length,1);
});
