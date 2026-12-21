// Offline listening reels and double-reference five-second trials. The audio
// engine is identical to the one embedded in the site. No listener data.
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {randomInt} from 'node:crypto';
import {stations} from '../src/discovery.js';
import {profiles,loadArrangement,profileById} from '../src/profiles.js';
import {createMusic,cityPhrase} from '../src/music.js';
import {createMusic as original} from '../src/legacy.js';
import {measure} from '../src/loudness.js';
const out=process.argv[2]||'auditions', mode=process.argv[3]||'all';
mkdirSync(out,{recursive:true});
const sr=48000, styles=['ambient','lofi','minimal'];
const isLegacy=s=>s==='original';
const all=[1,1,1,1,1,1,1],dry=[1,1,1,1,1,0,0];
async function clip([city,weather,style='ambient',version='new'],seconds,seed=1987,levels=all) {
  const place=stations[city], profile=profileById(weather);
  const w={...profile.weather,city:place.name,lat:place.lat,lon:place.lon,style};
  if(!isLegacy(version))w.arrangement=await loadArrangement(weather);
  const engine=(isLegacy(version)?original:createMusic)(sr,w,seed);
  engine.setLevels(levels);
  const len=Math.round(sr*seconds);
  const l=new Float32Array(len),r=new Float32Array(len);
  let peak=0;
  for(let i=0;i<len;i+=128)engine.render(l.subarray(i,i+128),r.subarray(i,i+128));
  for(let i=0;i<len;i++){
    const env=Math.min(1,i/(sr*.01),(len-1-i)/(sr*.15));
    l[i]*=env;r[i]*=env;
    peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]));
  }
  const before=measure(l,r,sr), gain=Math.min(.88/peak,10**((-22-before)/20));
  if(!Number.isFinite(gain)||!Number.isFinite(before))throw Error("Invalid audio");
  for(let i=0;i<len;i++){l[i]*=gain;r[i]*=gain;}
  return {l,r,name:[place.name,profile.name,style,version].join(' · '),lufs:measure(l,r,sr),voice:cityPhrase(w).instrument};
}
function wav(name,parts,mono=true) {
  const rate=mono?24000:sr,channels=mono?1:2;
  const seconds=parts.reduce((n,c)=>n+(typeof c==='number'?c:c.l.length/sr),0);
  const b=Buffer.alloc(44+Math.ceil(seconds*rate)*channels*2);
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
  b.writeUInt16LE(1,20);b.writeUInt16LE(channels,22);b.writeUInt32LE(rate,24);
  b.writeUInt32LE(rate*channels*2,28);b.writeUInt16LE(channels*2,32);b.writeUInt16LE(16,34);
  b.write('data',36);b.writeUInt32LE(b.length-44,40);
  let j=44;
  for(const c of parts) {
    if(typeof c==='number'){j+=Math.round(c*rate)*channels*2;continue;}
    const {l,r}=c;
    if(mono) for(let i=0;i<l.length;i+=2){
      b.writeInt16LE(Math.round(8191*(l[i]+l[i+1]+r[i]+r[i+1])),j);j+=2;
    } else for(let i=0;i<l.length;i++){
      b.writeInt16LE(Math.round(32767*l[i]),j);b.writeInt16LE(Math.round(32767*r[i]),j+2);j+=4;
    }
  }
  writeFileSync(join(out,name+'.wav'),b);
}
async function reel(name,rows,seconds,mono=true) {
  const parts=[], sheet=[];
  for(const row of rows) {
    const c=await clip(row,seconds);
    sheet.push([row[0],c.name,c.voice,c.lufs.toFixed(2)]);
    parts.push(c,.3);
  }
  wav(name,parts,mono);
  writeFileSync(join(out,name+'.json'),JSON.stringify(sheet,null,2));
}
// Pairs chosen before listening. The city, seed and style are matched across
// weather trials. In city trials the weather profile and style are fixed.
// X uses an independent seed. Air and Drops stay muted throughout the test.
const weatherPairs=[
  ['fog-day','overcast-day'],['rain-night','showers-night'],['wind-day','breeze-day'],
  ['cold-day','hot-day'],['clear-night','clouds-night'],['drizzle-day','rain-day'],
  ['snow-night','fog-night'],['showers-day','downpour-day'],['overcast-night','overcast-day'],
  ['clear-day','clear-night'],['storm-day','downpour-day'],['fog-day','fog-night'],
  ['rain-day','rain-night'],['hot-day','breeze-day'],['clear-day','cold-day'],
  ['clouds-day','overcast-day'],['wind-night','storm-night'],['snow-day','drizzle-day'],
  ['hot-night','cold-night'],['breeze-night','wind-night']
];
const cityPairs=[[4,24],[8,17],[0,5],[1,2],[3,10],[6,13],[15,19],[7,16],[11,12],[18,20],
  [9,21],[14,22],[23,25],[0,1],[2,6],[8,4],[3,23],[10,15],[17,18],[7,11]];
if(mode==='blind'||mode==='all'){
  for(const type of ['city','weather']) {
    const answers=[];
    for(let batch=0;batch<5;batch++){
      const parts=[];
      for(let trial=0;trial<4;trial++){
        const i=4*batch+trial, style=styles[i%3];
        const pair=type==='city'?cityPairs[i].map(c=>[c,profiles[(i*7+i%5)%28].id,style]):
          weatherPairs[i].map(w=>[(i*9)%26,w,style]);
        const x=randomInt(2), seed=7341+461*i;
        const A=await clip(pair[0],5,seed,dry),B=await clip(pair[1],5,seed,dry),X=await clip(pair[x],5,seed+127,dry);
        const levels=[A,B,X].map(c=>c.lufs);
        if(Math.max(...levels)-Math.min(...levels)>.5) throw Error('Level spread '+levels.join(','));
        answers.push({trial:i+1,a:A.name,b:B.name,seed,levels,answer:x?'B':'A'});
        parts.push(A,.35,B,.35,X,1);
      }
      wav(type+'-trial-'+(batch+1),parts);
      console.log(type,batch+1,'ready');
    }
    writeFileSync(join(out,type+'-key.json'),JSON.stringify(answers,null,2));
  }
}
if(mode==='reels'||mode==='all'){
  for(const style of styles){
    for(let i=0;i<28;i+=7){
      await reel(style+'-'+i,profiles.slice(i,i+7).map(p=>[0,p.id,style]),7);
      console.log(style,i,'ready');
    }
  }
  for(let i=0;i<26;i+=7){
    await reel('cities-'+i,stations.slice(i,i+7).map((_,k)=>[k+i,'clear-day','ambient']),7);
    console.log('cities',i,'ready');
  }
}
if(mode==='examples'||mode==='all'){
  await reel('Weather-in-Tokyo',['clear-day','fog-day','rain-day','showers-day','snow-night','storm-night'].map(key=>[0,key]),9.7,false);
  await reel('Six-cities',[0,1,3,6,18,9].map(index=>[index,'clear-day']),9.7,false);
  await reel('Then-and-now',['original','new'].flatMap(engine=>['overcast-day','fog-day'].map(key=>[0,key,'ambient',engine])),9.7,false);
}
