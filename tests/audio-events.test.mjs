import test from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { cityPhrase, createMusic, explainArrangement, instrumentName, weatherScore } from '../src/music.js';
import { useRadio } from '../src/useRadio.js';
import { profileById, loadArrangement, profiles } from '../src/profiles.js';

async function tune(id, style='minimal') {
  return { ...profileById(id).weather, city:'Tokyo', lat:35.6762, lon:139.6503,
    style, arrangement:await loadArrangement(id) };
}
function run(engine, blocks) {
  const l=new Float32Array(128), r=new Float32Array(128);
  for (let i=0; i<blocks; ++i) engine.render(l,r);
  return engine.meters();
}
function globals(t, values) {
  for (const [key,value] of Object.entries(values)) {
    const previous=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>previous ? Object.defineProperty(globalThis,key,previous) : delete globalThis[key]);
  }
}

test('Descriptions match authored cities, all banks, and the fallback when a bank is missing', async ()=>{
  for (const profile of profiles) {
    const w=await tune(profile.id);
    const {id,voice}=explainArrangement(w);
    assert.equal(id,profile.id);
    assert.equal(voice,w.arrangement.voice);
    assert.ok(instrumentName(voice));
    assert.equal(cityPhrase(w).authored,true);
    assert.equal(cityPhrase({...w,lat:0,lon:0}).authored,false);
  }
  assert.deepEqual(explainArrangement(profileById('rain-day').weather),{id:'standby',voice:'guitar'});
});

test('Actual attack sample, transposed pitch and one event per paired instrument', async ()=>{
  for (const rate of [44100,48000]) {
    const w={...await tune('clear-night','ambient'),city:'Mexico City',lat:19.43,lon:-99.13};
    const music=createMusic(rate,w,71);
    music.setLevels([0,0,1,0,0,0,0]);
    assert.equal(cityPhrase(w).voice,'paired');
    assert.equal(music.meters().bar,-1);
    assert.deepEqual(run(music,3).events,[]); // Pluck starts 9 ms after the grid.
    const {events,time,tick,bar,part,arrangementId}=run(music,1);
    assert.deepEqual([bar,tick,part,arrangementId],[0,0,0,'clear-night']);
    assert.equal(time,512/rate);
    assert.equal(events.length,1);
    assert.equal(events[0].layer,2);
    assert.equal(events[0].time,Math.round(.009*rate)/rate);
    assert.equal(events[0].pitch,cityPhrase(w).notes[0]+weatherScore(w).transpose);
    assert.ok(events[0].duration>0);
    assert.deepEqual(run(music,30).events,[],'the detuned octave is not a separate note');
  }
});

test('Solo waits through a Lead rest, can be cancelled, and keeps the mixer intact', async ()=>{
  const music=createMusic(44100,await tune('wind-day'),21);
  music.setLevels([.6,1,.7,.55,1,.9,0]);
  let m=run(music,1);
  while (m.bar<4 && m.time<18) m=run(music,24);
  assert.equal(m.bar,4);
  music.setSolo(2);
  m=run(music,180);
  assert.equal(m.pendingSolo,2);
  assert.equal(m.solo,null);
  assert.ok(m.events.some(e=>e.layer===4),'the beat continues during the wait');
  music.setSolo(null);
  assert.equal(music.meters().pendingSolo,null);
  music.setSolo(2);
  do {
    m=run(music,8);
    if (m.pendingSolo===2) assert.ok(!m.events.some(e=>e.layer===2));
  } while (m.pendingSolo && m.time<25);
  assert.equal(m.bar,6);
  assert.equal(m.solo,2);
  assert.ok(m.events.some(e=>e.layer===2));
  // The first returning phrase has rests between each of its three notes.
  m=run(music,1100);
  assert.ok(m.events.length && m.events.every(e=>e.layer===2));
  music.setSolo(3);
  m=run(music,500);
  assert.ok(m.events.length && m.events.every(e=>e.layer===3));
  music.setLevels([.6,0,.7,.55,1,.9,0]);
  music.setSolo(null);
  m=run(music,600);
  assert.ok(m.events.some(e=>e.layer===4));
  assert.ok(m.events.every(e=>e.layer!==1 && e.layer!==6),'muted layers stay muted');
});

test('Worklet sends only fresh events and suppresses hidden or muted attacks',async t=>{
  let Processor;
  const packets=[];
  globals(t,{sampleRate:48000,AudioWorkletProcessor:class {
    port={postMessage:data=>packets.push(data)};
  },registerProcessor(name,ctor){ Processor=ctor; }});
  await import('../src/music.js?event-worklet-test');
  const proc=new Processor({processorOptions:{weather:await tune('clear-day'),levels:Array(7).fill(1),seed:31}});
  const channels=[new Float32Array(128),new Float32Array(128)];
  const block=()=>proc.process([], [channels]);
  const send=data=>proc.port.onmessage({data});
  block();
  assert.equal(packets[0].events.find(e=>e.layer===4).time,0);
  send({visible:false});
  for(let i=0;i<240;i++) block();
  assert.equal(packets.length,1);
  send({visible:true});
  block();
  assert.ok(packets.at(-1).events.every(e=>e.time>=241*128/48000));
  send({tracking:false});
  for(let i=0;i<180;i++) block();
  assert.deepEqual(packets.at(-1).events,[]);
  send({weather:await tune('storm-night'),tracking:true,solo:3});
  for(let i=0;i<550;i++) block();
  const after=packets.filter(p=>p.epoch===1);
  assert.ok(after.length);
  assert.ok(after.every(p=>p.arrangementId==='storm-night' && p.solo===3));
  const events=after.flatMap(p=>p.events);
  assert.ok(events.length>0 && events.every(e=>e.layer===3));
  assert.ok(events.every((e,i)=>!i||e.time>=events[i-1].time));
  send({close:true});
  assert.equal(block(),false);
});

// Use the real React hook and compatibility renderer with only host I/O stubbed.
test('Radio retains a bounded rolling history without persisting temporary solos',async t=>{
  let context,processor,radio;
  const node=()=>({connect(){},disconnect(){}});
  const store=new Map();
  const win=Object.assign(new EventTarget(),{
    HTMLIFrameElement:class {},HTMLInputElement:class {},HTMLElement:class {},
    AudioContext:class {
      constructor() { context=this; }
      sampleRate=48000; currentTime=0; state='running'; destination=node();
      async resume() {} async suspend() {} async close() {}
      createAnalyser=node;
      createGain=()=>({...node(),gain:{setTargetAtTime(){}}});
      createBuffer=()=>({});
      createBufferSource=()=>({...node(),start(){}});
      createScriptProcessor=()=>processor=node();
    },
  });
  win.document=Object.assign(new EventTarget(),{nodeType:9,defaultView:win,hidden:false});
  globals(t,{window:win,document:win.document,navigator:{},IS_REACT_ACT_ENVIRONMENT:true,
    localStorage:{getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value)}});
  const root=createRoot(Object.assign(new EventTarget(),{nodeType:1,nodeName:'DIV',tagName:'DIV',
    ownerDocument:document,namespaceURI:'http://www.w3.org/1999/xhtml'}));
  function Probe({w}) { radio=useRadio(w); return null; }
  async function station(id) {
    const w=await tune(id);
    await act(async()=>root.render(createElement(StrictMode,null,createElement(Probe,{w}))));
  }
  const channels=[new Float32Array(2048),new Float32Array(2048)];
  const render=n=>act(async()=>{
    for(let i=0;i<n;i++) {
      processor.onaudioprocess({outputBuffer:{getChannelData:i=>channels[i]}});
      context.currentTime+=2048/context.sampleRate;
    }
  });
  const saved=()=>store.get('pangea.radio.mix.v1');
  const events=()=>radio.eventRef.current.events;
  try {
    await station('storm-day');
    assert.equal(radio.bar,-1);
    await act(async()=>radio.setLevel(1,.35));
    const before=saved();
    await act(async()=>radio.play());
    await render(330);
    const {time,stamp}=radio.eventRef.current;
    assert.ok(time>12 && stamp>0);
    assert.ok(events().length>10 && events().length<=256);
    assert.ok(events().every(e=>e.time>=time-12 && e.time<=time));
    await act(async()=>radio.setSolo(3));
    await render(40);
    assert.equal(radio.solo,3);
    assert.ok(events().length && events().every(e=>e.layer===3));
    await act(async()=>radio.setSolo(null));
    assert.equal(radio.levels[1],.35);
    assert.equal(saved(),before);
    await station('fog-night');
    await render(20);
    assert.equal(radio.arrangementId,'fog-night');
    assert.ok(events().every(e=>e.time>=time+1.6));
    await act(async()=>radio.toggleMute());
    await render(30);
    assert.deepEqual(events(),[]);
    await act(async()=>radio.toggleMute());
    await render(30);
    assert.ok(events().length);
    document.hidden=true;
    await act(async()=>document.dispatchEvent(new Event('visibilitychange')));
    await render(20);
    assert.deepEqual(events(),[]);
    document.hidden=false;
    await act(async()=>document.dispatchEvent(new Event('visibilitychange')));
    await render(30);
    assert.ok(events().length);
    await act(async()=>radio.pause());
    const held=radio.eventRef.current;
    await render(3);
    assert.equal(radio.eventRef.current,held);
  } finally { await act(async()=>root.unmount()); }
});
