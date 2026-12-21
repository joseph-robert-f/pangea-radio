import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {useWeather} from './useWeather.js';
import {useRadio} from './useRadio.js';
import {weatherScore,classifyWeather} from './music.js';
import {useArrangement} from './useArrangement.js';
import WeatherLibrary from './WeatherLibrary.jsx';
import {useDiscovery,placeKey} from './discovery.js';
import {canonical,same,initialTuning,stationURL} from './stations.js';
import {usePins} from './usePins.js';
import {getPref,putPref} from './storage.js';
import {presets,standby,temperature,windSpeed,elapsed,localTime} from './tuner.js';
import {Glyph,Mixer,City,Timer,Dialog,CompactPlayer} from './Controls.jsx';
import Instrument from './Instrument.jsx';
import About from './About.jsx';
import {explainStation} from './explain.js';
import {viewFor,stationStatus as statuses} from './views.js';
import {WorldTuner} from './WorldTuner.jsx';

const review = import.meta.env.DEV || import.meta.env.MODE === 'listening';
const sources={auto:'Estimated from your IP address',manual:'Saved in this browser',loading:'Finding your city…',fallback:'Default city'};
const noData={weather:null,status:'loading'};

function Masthead({open,left,home,away,goHome,view}) {
  return <header className="banner">
    <div className="brand"><img src="/pangea.png" alt="" width="72" height="72"/><h1>Pangea Radio</h1></div>
    <nav className="pages" aria-label="Main">
      <a href="#radio" aria-current={view==='radio'?'page':undefined}><Glyph name="radio-tower" size={20}/>Radio</a>
      <a href="#about" aria-current={view==='about'?'page':undefined}><Glyph name="circle-info" size={20}/>About</a>
    </nav>
    <nav className="utilities" aria-label="Radio controls">
      <button className={away?'away':''} onClick={goHome} title={away?'Return to '+(home?.name||'home'):'Home city'}
        aria-label={away?'Return home to '+(home?.name||'your city'):'Home city'}><Glyph name="home" size={22}/><span>Home</span></button>
      <button aria-haspopup="dialog" onClick={()=>open('sleep')} aria-label={left?'Sleep timer, '+elapsed(left)+' remaining':'Sleep timer'} title="Sleep timer">
        <Glyph name="alarm-clock" size={22}/><span className={left?'countdown':''}>{left?elapsed(left):'Sleep'}</span>
      </button>
      <button aria-haspopup="dialog" onClick={()=>open('settings')} title="Settings" aria-label="Settings"><Glyph name="gear" size={22}/><span>Settings</span></button>
    </nav>
  </header>;
}

function Preferences({close,open,wx,imperial,units}) {
  return <Dialog title="Settings" close={close}>
    <div className="prefs">
      <h3>Home city</h3>
      <button className="raised home-edit" onClick={()=>open('city')}>
        <Glyph name="home" size={23}/><span>{wx.place?.name || 'Finding your city…'}{wx.place&&<small>{sources[wx.locationSource]}</small>}</span>
        <Glyph name="chevron-right" size={22}/>
      </button>
      <h3 id="units">Weather units</h3>
      <div className="unit-options" role="group" aria-labelledby="units">
        <button className="raised" aria-pressed={!imperial} aria-label="Celsius and kilometers per hour" onClick={()=>units(false)}>°C · km/h</button>
        <button className="raised" aria-pressed={imperial} aria-label="Fahrenheit and miles per hour" onClick={()=>units(true)}>°F · mph</button>
      </div>
    </div>
  </Dialog>;
}

function WeatherPanel({close,reading,place,imperial,isHome,refresh,open}) {
  const w=reading.weather;
  const [working,setWorking]=useState(false);
  async function check() {
    setWorking(true);
    try {await Promise.all([refresh(),new Promise(resolve=>setTimeout(resolve,550))]);}
    finally {setWorking(false);}
  }
  return <Dialog title="City weather" close={close}>
    <div className="details">
      <h3>{place?.name || 'Your city'}{place?', '+place.country:''}</h3>
      <p role="status">{working?'Updating…':statuses[reading.status]}{!working&&w?' · '+localTime(w.time,place?.tz)+' local time':''}</p>
      {w&&<dl className="sunken">
        <div><dt>{weatherScore(w).title}</dt><dd>{temperature(w,imperial)}</dd></div>
        <div><dt>Wind</dt><dd>{windSpeed(w,imperial)}</dd></div>
        <div><dt>Cloud cover</dt><dd>{w.cloud}%</dd></div>
        <div><dt>Humidity</dt><dd>{w.humidity}%</dd></div>
        <div><dt>Precipitation · {Math.round(w.interval/60)} min</dt><dd>{imperial?(w.precip/25.4).toFixed(2)+' in':w.precip+' mm'}</dd></div>
      </dl>}
      <div className="detail-actions">{isHome&&<button className="raised" onClick={()=>open('city')}>Change home city</button>}
        <button disabled={working} className="raised" onClick={check}><Glyph name="refresh"/> Refresh</button></div>
    </div>
  </Dialog>;
}

export function App() {
  const wx=useWeather();
  const [view,setView]=useState(()=>viewFor(location.hash));
  const [selected,select]=useState(null);
  const beforeStage=useRef('radio');
  const searchRef=useRef(null);
  const [shareStyle,setShareStyle]=useState(()=>new URLSearchParams(location.search).has('style'));
  const scrollTarget=useRef(null);
  const firstView=useRef(true);
  const [initial]=useState(()=>initialTuning(location.search,getPref('style')));
  const [away,travel]=useState(initial.away);
  const {pins,togglePin,canSave}=usePins();
  const [imperial,setUnits]=useState(()=>getPref('units')==='US');
  const [style,pickStyle]=useState(initial.style);
  const [modal,open]=useState(null);
  const [reset,clearFilters]=useState(0);
  const [preset,preview]=useState(initial.preset);
  const [now,setNow]=useState(Date.now);
  const [deadline,setDeadline]=useState(0);
  const {records,busy,refresh}=useDiscovery([...pins,away]);
  const homeReading=useMemo(()=>({weather:wx.weather,status:wx.status}),[wx.weather,wx.status]);
  const isHome=!away||same(wx.place,away);
  const place=isHome?wx.place:away;
  const reading=isHome?homeReading:(records[placeKey(place)]||noData);
  const w=preset?presets[preset-1][2]:reading.weather;
  const profileId=w?classifyWeather(w)+(w.day?'-day':'-night'):null;
  const bank=useArrangement(profileId);
  const minute=Math.floor(now/60000);
  const hour=useMemo(()=>{
    if(preset) return w.hour;
    if(!place?.tz||!w) return undefined;
    // The reading sets daylight even around unusual sunrises or polar nights.
    const time=reading.status==='stale'?w.time:minute*60000;
    return Number(new Intl.DateTimeFormat('en-US',{timeZone:place.tz,hour:'2-digit',hourCycle:'h23'}).format(time));
  },[minute,preset,w,place,reading.status]);
  const weather=useMemo(()=>({...w||standby,style,city:place?.name||'',lat:place?.lat||0,lon:place?.lon||0,
    hour,presetName:preset?presets[preset-1][0]:undefined,arrangement:bank.data,status:preset?'preset':reading.status}),[place,w,style,preset,reading.status,hour,bank.data]);

  const score=useMemo(()=>weatherScore(weather),[weather]);
  const radio=useRadio(weather, !!w && !bank.data && !bank.failed);
  const source=isHome?wx.locationSource:'away';
  const station=useMemo(()=>explainStation({weather,score,w,place,reading,preset,imperial,bank}),
    [weather,score,w,place,reading,preset,imperial,bank.failed]);
  const back=useCallback(()=>{
    if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
    location.hash=beforeStage.current;
  },[]);
  useEffect(()=>{
    // Back and Forward can restore the query from an earlier view. Keep the
    // same station playing and don't add a history entry for each tune.
    function syncLink(){
      const url=stationURL(location.href,{away,style,preset},shareStyle);
      if(url!==location.href)history.replaceState(history.state,'',url);
    }
    syncLink();
    window.addEventListener('popstate',syncLink);
    return ()=>window.removeEventListener('popstate',syncLink);
  },[away,style,preset,shareStyle]);
  useEffect(()=>{
    function navigate(){
      const next=viewFor(location.hash);
      if(next!=='about')select(null);
      if(next!=='performance'&&document.fullscreenElement)document.exitFullscreen().catch(()=>{});
      open(null); setView(next);
    }
    // History entries with different searches can fire only popstate.
    window.addEventListener('popstate',navigate);
    window.addEventListener('hashchange',navigate);
    return ()=>{
      window.removeEventListener('popstate',navigate);
      window.removeEventListener('hashchange',navigate);
    };
  },[]);
  useEffect(()=>{
    if(view!=='performance'||modal)return;
    const esc=e=>{if(e.key==='Escape'&&!document.fullscreenElement&&!e.defaultPrevented)back();};
    window.addEventListener('keydown',esc);
    return ()=>window.removeEventListener('keydown',esc);
  },[view,modal,back]);
  useLayoutEffect(()=>{
    document.title=({radio:'Pangea Radio',about:'About · Pangea Radio',performance:'Performance · Pangea Radio'})[view];
    document.querySelector('meta[name="description"]').content=({
      radio:'Pangea Radio makes music in your browser using the weather in the city you pick.',
      about:'How Pangea Radio turns local weather into music, with two short clips from your station.',
      performance:'The live score for your station on Pangea Radio.'
    })[view];
    if(firstView.current){firstView.current=false;return;}
    const target=scrollTarget.current;
    scrollTarget.current=null;
    if(target)focusSignals();
    else {
      window.scrollTo(0,0);
      document.querySelector('main')?.focus({preventScroll:true});
    }
  },[view]);
  function focusSignals(){
    const section=document.getElementById('signals');
    if(section){section.tabIndex=-1;section.focus({preventScroll:true});section.scrollIntoView({block:'start'});}
  }
  function showSignals(id){
    if(id)scrollTarget.current=id;
    location.hash='about';
  }
  function onStage(){
    beforeStage.current=view;
    location.hash='performance';
  }
  useEffect(()=>{select(null);},[placeKey(place),preset]);
  const left=Math.max(0,Math.ceil((deadline-now)/1000));
  const clock=useMemo(()=>preset?(w.day?'Daytime':'Nighttime'):localTime(minute*60000,place?.tz),[minute,place,preset,w]);
  const close=()=>open(null);
  useEffect(()=>{
    const tick=()=>setNow(Date.now());
    const timer=setInterval(tick,deadline?500:5000);
    document.addEventListener('visibilitychange',tick);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',tick);};
  },[deadline]);
  useEffect(()=>{
    if (deadline && now>=deadline) {
      setDeadline(0);
      radio.pause();
    }
  },[deadline,now,radio.pause]);
  function setTimer(mins) {
    const start=Date.now();
    setNow(start);
    setDeadline(mins?start+mins*60000:0);
    close();
  }
  function units(us) {
    setUnits(us);
    putPref('units',us?'US':'metric');
  }
  function changeStyle(id) {
    setShareStyle(true);
    pickStyle(id);
    putPref('style',id);
  }
  const tune=useCallback(item=>{
    travel(same(wx.place,item)?null:canonical(item));
    preview(0);
    radio.playStation();
  },[wx.place,radio.playStation]);
  function home() {
    travel(null);
    preview(0);
    clearFilters(n=>n+1);
  }
  function setHome(item) {
    home();close();
    if(item) wx.choosePlace(item);
    else wx.autoLocate();
  }
  function selectPreset(id) {
    preview(id);
    if(id) radio.playStation();
  }
  const insights={station,radio,weather,score,w,place,reading,preset,imperial,bank,source,selected,onSelect:select};
  const immersive=view==='performance', about=view==='about';
  return <main tabIndex={-1} className={'shell view-'+view}>
    {!immersive&&<Masthead {...{open,left,view}} home={wx.place} away={!isHome||!!preset}
      goHome={()=>isHome&&!preset?open('city'):home()}/>}
    {!about&&<Instrument {...insights} {...{view,pins,togglePin,style,changeStyle,open,clock,showSignals,onStage}}
      live={()=>preview(0)} onBack={back} searchCities={()=>searchRef.current?.()}/>}
    {bank.failed&&<div className="notice" role="status">The weather part didn’t load. You’ll hear the standby melody for now.
      <button className="raised" onClick={bank.retry}>Retry</button></div>}
    {isHome&&(!preset||source==='fallback')&&wx.error&&<div role="status" className="notice">{wx.error}
      <button className="raised" onClick={()=>wx.refresh()}>Retry</button>
      <button className="raised" onClick={()=>open('city')}>Set home city</button></div>}
    {!isHome && !preset && reading.status==='offline' && <div className="notice" role="status">Weather unavailable for {place?.name}.
      <button className="raised" onClick={()=>refresh(place)}>Retry</button></div>}
    {!canSave&&<div className="notice" role="status">Your pins will disappear when you close this page.</div>}
    {about&&<About {...insights} expired={!!deadline&&now>=deadline}/>}
    <div hidden={view!=='radio'}>
    <WorldTuner simulated={!!preset} home={wx.place} {...{away,homeReading,pins,togglePin,tune,records,busy,refresh,imperial,minute,reset,searchRef}} active={place}/>
    </div>
    {!immersive&&<footer>
      {review&&<a className="room-link" href="?room"><Glyph name="headphone" size={20}/>Listening room</a>}
      <div>Weather by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> · Cities by <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a> · City lookup by <a href="https://www.geojs.io/privacy/" target="_blank" rel="noreferrer">GeoJS</a></div>
    </footer>}
    {modal==='city'&&<City close={close} place={wx.place} select={setHome} auto={()=>setHome(null)}/>}
    {modal==='sleep'&&<Timer {...{close,left,setTimer}}/>}
    {modal==='mix'&&<Mixer {...{radio,close}}/>}
    {modal==='settings'&&<Preferences {...{wx,close,open,imperial,units}}/>}
    {modal==='weather'&&<WeatherPanel {...{reading,place,isHome,imperial,close,open}}
      refresh={()=>isHome?wx.refresh():refresh(place)}/>}
    {modal==='presets'&&<WeatherLibrary {...{close,place,preset,imperial,reading,radio,bank}} select={selectPreset}/>}
    {!immersive&&<CompactPlayer key={view} about={about} goHome={!about&&(!isHome||preset) ? home : null} radio={radio} place={place?.name||'Pangea Radio'}
      subtitle={preset?'Preset · '+presets[preset-1][0]:!w?statuses[reading.status]:(reading.status==='stale'?'Last reading · ':'')+score.title}/>}
  </main>;
}
