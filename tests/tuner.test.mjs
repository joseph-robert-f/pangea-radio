import assert from 'node:assert/strict';
import test from 'node:test';
import {migrate} from '../src/storage.js';
import {placeKey,stations} from '../src/discovery.js';
import {distinct,hitStations,mapPoint,visiblePlaces,canonical,initialTuning,namesakes,searchTarget} from '../src/stations.js';
import {presets,elapsed} from '../src/tuner.js';
import {weatherScore} from '../src/music.js';

test('station links select a listed city, style and weather by stable ID',()=>{
  for (const [city,style,id,title] of [
    ['London','lofi','rain-day','Cold rain'],
    ['Tokyo','ambient','drizzle-day','Drizzle'],
    ['Singapore','minimal','clouds-night','Moonlit clouds']
  ]) {
    const link=new URLSearchParams({city:city.toLowerCase(),style,preset:id});
    const tuning=initialTuning(link.toString(),'minimal');
    assert.equal(tuning.away,stations.find(p=>p.name===city));
    assert.equal(tuning.style,style);
    assert.equal(presets[tuning.preset-1][0],title);
  }
});

test('ordinary visits and unrecognized links keep the saved style and actual weather',()=>{
  for(const search of ['','?city=no-such-city&style=unknown&preset=unknown']){
    assert.deepEqual(initialTuning(search,'lofi'),{away:null,style:'lofi',preset:0});
  }
  assert.deepEqual(initialTuning('?city=Reykjavik','invalid'),
    {away:stations.find(p=>p.name==='Reykjavík'),style:'ambient',preset:0});
});

test('old settings transfer once and cannot replace explicit Pangea changes',()=>{
  const m=new Map([['pelagia.units','US'],['pelagia.manualCity','old home'],['pelagia.radio.mix.v1','mix'],['pangea.units','metric']]);
  const store={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
  const keys=['manualCity','units','radio.mix.v1'];
  migrate(store,keys);
  assert.equal(m.get('pangea.manualCity'),'old home');
  assert.equal(m.get('pangea.radio.mix.v1'),'mix');
  assert.equal(m.get('pangea.units'),'metric');
  m.delete('pangea.manualCity');
  migrate(store,keys);
  assert.equal(m.get('pangea.manualCity'),undefined);
  assert.equal(m.get('pelagia.manualCity'),'old home');
});

test('every listed city has a corresponding hit on wide and narrow map surfaces',()=>{
  for (const width of [253,334,690,714]) {
    const h=Math.max(150,width/2);
    for(const p of stations) {
      const {x,y}=mapPoint(p);
      assert.ok(x>=0&&x<=1&&y>=0&&y<=1);
      assert.equal(hitStations(stations,width,h,x*width,y*h)[0],p);
      assert.ok(hitStations(stations,width,h,x*width+21,y*h-21).includes(p));
    }
  }
});

test('night and rain filters exclude stale, unknown, and offline conditions',()=>{
  const [a,b,c]=stations;
  const live={status:'live',weather:{day:0,code:61,rain:0}};
  const records={[placeKey(a)]:live,[placeKey(b)]:{...live,status:'stale'},[placeKey(c)]:{status:'offline'}};
  const view={places:stations,records,query:'',pins:[b]};
  assert.deepEqual(visiblePlaces({...view,filter:'rain'}),[a]);
  assert.deepEqual(visiblePlaces({...view,filter:'night'}),[a]);
  assert.deepEqual(visiblePlaces({...view,filter:'pins'}),[b]);
  assert.deepEqual(visiblePlaces({...view,filter:'night',query:'London'}),[]);
  assert.equal(visiblePlaces({...view,query:'reykjavik',filter:'all'})[0].name,'Reykjavík');
});

test('city search puts exact names first and waits for a clear choice',()=>{
  const newYork=stations.find(p=>p.name==='New York');
  const york={name:'York',region:'England',country:'United Kingdom',lat:53.96,lon:-1.08};
  const other={name:'York',region:'Pennsylvania',country:'United States',lat:39.96,lon:-76.73};
  const query=' YORK ';
  const view={places:[newYork],records:{},query,filter:'all',pins:[]};
  const local=visiblePlaces(view);
  assert.equal(searchTarget({shown:local,query,pending:true}),null);
  assert.equal(searchTarget({shown:local,query,failed:true}),null);
  assert.equal(searchTarget({shown:local,query:''}),null);
  const shown=visiblePlaces({...view,found:[{...newYork,lat:newYork.lat+.001},york]});
  assert.deepEqual(shown,[york,newYork]);
  assert.equal(searchTarget({shown,query}),york);
  const ambiguous=visiblePlaces({...view,found:[york,other]});
  assert.deepEqual(ambiguous,[york,other,newYork]);
  assert.equal(searchTarget({shown:ambiguous,query}),null);
  assert.equal(searchTarget({shown:ambiguous,query:'yor'}),null);
});

test('pinned cities with the same name and country get regional labels',()=>{
  const oregon={name:'Portland',region:'Oregon',country:'United States',lat:45.52,lon:-122.68};
  const maine={...oregon,region:'Maine',lat:43.66,lon:-70.25};
  const australia={...oregon,region:'Victoria',country:'Australia',lat:-38.35,lon:141.61};
  const pins=[oregon,maine,australia];
  const shown=visiblePlaces({places:pins,records:{},query:'',filter:'pins',pins});
  assert.deepEqual(namesakes(shown),new Set([oregon,maine]));
  assert.equal(namesakes([oregon,australia]).size,0);
});

test('nearby geocoder and directory results share one pin, namesakes remain distinct',()=>{
  const london=stations.find(p=>p.name==='London');
  const geo={...london,lat:london.lat+.001};
  const namesake={...london,lat:42.98,lon:-81.24};
  assert.equal(canonical(geo),london);
  assert.deepEqual(distinct([london,geo,namesake]),[london,namesake]);
});

test('presets keep their time of day and a finite tempo in each of the three styles',()=>{
  for(const [, ,weather] of presets)for(const style of ['ambient','lofi','minimal']) {
    const score=weatherScore({...weather,style});
    assert.ok(score.bpm>0 && Number.isFinite(score.bpm));
    assert.equal(score.day,weather.day);
  }
  assert.equal(elapsed(3601),'1:00:01');
});
