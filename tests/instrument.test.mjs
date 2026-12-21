import {test} from 'node:test';
import assert from 'node:assert/strict';
import {viewFor,exampleGuide,voices} from '../src/views.js';
import {createMusic,weatherScore} from '../src/music.js';
import {profileById,loadArrangement} from '../src/profiles.js';
import {explainStation} from '../src/explain.js';

test('direct and unknown hashes keep navigation within the three public views',()=>{
  assert.equal(viewFor('#about'),'about');
  assert.equal(viewFor('#performance'),'performance');
  for(const hash of ['','#radio','#room','#offline','#about?x'])assert.equal(viewFor(hash),'radio');
});

test('About describes the selected example, volume and manual resume state',()=>{
  const radio={playing:true};
  const props={weather:{status:'live',arrangement:{}},place:{name:'Tokyo'},radio,example:{},bank:{}};
  const guide=()=>exampleGuide(props);
  assert.match(guide().status,/pause the radio/);
  radio.playing=false;
  assert.equal(guide().status,'');
  Object.assign(radio,{playing:false,resumeRequired:true});
  assert.equal(guide().status,'');
  props.example={layer:2,loading:true};
  assert.match(guide().status,/Preparing city melody/);
  props.example={layer:3};
  assert.match(guide().status,/Playing weather instrument/);
  radio.muted=true;
  assert.match(guide().status,/Unmute/);
  props.example.error='Audio blocked';
  assert.match(guide().status,/Audio blocked/);
});

test('About waits for a real station and bank, but allows offline and fallback examples',()=>{
  const props={weather:{status:'loading'},place:null,radio:{},example:{},bank:{}};
  const waiting=()=>exampleGuide(props).waiting;
  assert.ok(waiting());
  props.place={name:'Tokyo'};
  assert.ok(waiting());
  props.weather.status='live';
  assert.ok(waiting());
  props.bank.failed=true;
  assert.equal(waiting(),false);
  props.bank.failed=false;
  props.weather.status='offline';
  assert.equal(waiting(),false);
  props.weather.status='preset';
  assert.ok(waiting());
  props.weather.arrangement={};
  assert.equal(waiting(),false);
});

test('About names both parts without a running commentary on the melody',()=>{
  assert.deepEqual(voices,{2:'City melody',3:'Weather instrument'});
});

test('numeric weather comparisons keep the style and arrangement pace fixed',async()=>{
  const w=profileById('rain-day').weather;
  const weather={...w,city:'Tokyo',lat:35.68,lon:139.65,style:'ambient',arrangement:await loadArrangement('rain-day')};
  const score=weatherScore(weather);
  const station=explainStation({weather,score,w,preset:2,imperial:false});
  const insight=id=>station.signals.find(s=>s.id===id).insight;
  assert.match(insight('wind'),/from 68 to 76 BPM/);
  assert.match(insight('rain'),/5 mm per hour/);
  assert.match(insight('light'),/in C .*76 BPM/);
  assert.match(insight('humidity'),/notes ring longer/);
  assert.equal(station.signals.find(s=>s.id==='humidity').value, w.humidity+'%');
  assert.match(station.signals.find(s=>s.id==='rain').detail,/half a beat/);
  const standby=explainStation({weather,score,w:null,reading:{status:'loading'}});
  assert.ok(standby.signals.every(s=>!s.insight));
});

test('the grid follows exact bar and tick boundaries, resets on retune and stops when hidden',async()=>{
  const sky=async id=>({...profileById(id).weather,style:'lofi',arrangement:await loadArrangement(id)});
  const engine=createMusic(48000,await sky('clear-day'),21);
  const a=new Float32Array(128),b=new Float32Array(128);
  const blocks=n=>{for(let i=0;i<n;i++)engine.render(a,b);return engine.meters();};
  const snapshot=blocks(1500);
  assert.ok(snapshot.beats.length>=17);
  for(const [i,beat] of snapshot.beats.entries()){
    assert.equal(beat.tick,i%16);assert.equal(beat.bar,Math.floor(i/16));
    assert.ok(beat.time<snapshot.time);
    if(i>0)assert.ok(beat.time>snapshot.beats[i-1].time);
  }
  engine.setWeather(await sky('snow-night'));
  const next=blocks(200);
  assert.ok(next.epoch>snapshot.epoch);
  assert.equal(next.beats[0].tick,0);assert.equal(next.beats[0].bar,0);
  assert.ok(next.beats[0].time>=snapshot.time);
  engine.setTracking(false);
  const stopped=blocks(100);
  assert.deepEqual(stopped.beats,[]);assert.deepEqual(stopped.events,[]);
});
