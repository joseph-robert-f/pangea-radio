import {memo, useEffect, useImperativeHandle, useMemo, useRef, useState} from 'react';
import {Frame,Glyph,regionLabel,searchMessages} from './Controls.jsx';
import {placeKey,stations} from './discovery.js';
import {useCitySearch} from './useCitySearch.js';
import {distinct, same, pinned, visiblePlaces, namesakes, searchTarget, iconFor} from './stations.js';
import {localTime,temperature} from './tuner.js';
import {weatherScore} from './music.js';
import PixelMap from './PixelMap.jsx';
import './world.css';

export function Pin({pins,place,togglePin}) {
  const active=pinned(pins,place);
  const label=(active?'Unpin ':'Pin ')+place.name;
  return <button type="button" className="pin" aria-label={label+', '+regionLabel(place)} data-pinned={active} title={label}
    onClick={()=>togglePin(place)}>
    <Glyph name={active?'baseline-star':'star'} size={22}/>
  </button>;
}
const options=[['all','All','globe'],['rain','Rain','drop'],['night','Night','moon-stars'],['pins','Pinned','star']];
function Tuner({simulated,home,away,homeReading,active,pins,togglePin,tune,records,busy,refresh,imperial,minute,reset,searchRef}) {
  const [filter,setFilter]=useState('all');
  const [term,setTerm]=useState('');
  const [hover,setHover]=useState(null);
  const query=term.trim();
  const input = useRef(null);
  const list = useRef(null);
  useImperativeHandle(searchRef,()=>function focusSearch() {
    setFilter('all');
    if(list.current)list.current.scrollTop=0;
    // Keep focus in the tap handler so mobile browsers open the keyboard.
    const field=input.current;
    field.focus({preventScroll:true});
    field.select();
    field.scrollIntoView({block:'start',behavior:'instant'});
  },[]);
  const data = useMemo(()=>home ? {...records,[placeKey(home)]:homeReading} : records,[records,home,homeReading]);
  const {found,pending,failed,retry}=useCitySearch(filter==='all'?query:'');
  const base=useMemo(()=>distinct([home,...stations,away,...pins]),[home,away,pins]);
  const shown=useMemo(()=>visiblePlaces({places:base,records:data,query,filter,pins,found}),
    [base,query,found,filter,pins,data]);
  const regional=useMemo(()=>namesakes(shown),[shown]);
  const live=shown.filter(p=>data[placeKey(p)]?.status==='live');
  const others=live.filter(p=>!same(p,active));
  const unavailable=!busy && base.some(p=>['offline','stale'].includes(data[placeKey(p)]?.status));
  const noLive=unavailable && !base.some(p=>data[placeKey(p)]?.status==='live');
  useEffect(()=>{
    setFilter('all');setTerm('');setHover(null);
    if(list.current)list.current.scrollTop=0;
  },[reset]);
  useEffect(()=>{
    if(list.current)list.current.scrollTop=0;
    setHover(null);
  },[query,filter]);

  // A map click or random tune should expose its matching row without
  // scrolling the listener away from the player or interrupting search.
  useEffect(()=>{
    const box=list.current;
    const row=box?.querySelector('.listening');
    if(!row||!box.clientHeight) return;
    const rect=box.getBoundingClientRect(), line=row.getBoundingClientRect();
    if(line.top<rect.top || line.bottom>rect.bottom)
      box.scrollTop+=line.top-rect.top-(rect.height-line.height)/2;
  },[active]);

  function select(p) {
    setHover(null);
    tune(p);
  }
  function clear() {
    setTerm('');
    setFilter('all');
  }
  function surprise() {
    if(others.length) select(others[Math.floor(Math.random()*others.length)]);
  }
  const count=shown.length;
  const searchLabel=filter==='all'?'Search cities':'Search these cities';
  const msg=pending?searchMessages.pending:failed?searchMessages.failed:
    query.length===1 && filter==='all'?searchMessages.short:
    query?searchMessages.empty:
    filter==='pins'?'Use the star to pin a city.':
    busy?'Checking the weather…':
    noLive?'This filter needs live weather.':
    filter==='rain'?'No cities are reporting rain.':
    'No nighttime readings.';
  const tabs=<div className="filters" role="group" aria-label="Filter stations">
    {options.map(([id,title,icon])=><button className="raised" key={id}
      aria-pressed={filter===id} onClick={()=>{setTerm('');setFilter(id);}}>
      <Glyph name={icon} size={18}/>{title}{id==='pins'&&pins.length>0&&<span> {pins.length}</span>}
    </button>)}
  </div>;
  const toolbar=<div className="toolbar">
    {tabs}
    <button className="raised shuffle" title="Play a random city" aria-label="Surprise me with a random city" disabled={!others.length}
      onClick={surprise}><Glyph name="shuffle" size={19}/><span>Surprise me</span></button>
  </div>;
  return <Frame type="world" name={<><Glyph name="globe" size={20}/>World tuner</>} id="tuner"
    extra={<span className="total" role="status">{count} {count===1?'city':'cities'}</span>}>
    {toolbar}
    <div className="lookup sunken">
      <Glyph name="search" size={22}/>
      <input type="search" ref={input} value={term} aria-label={searchLabel}
        placeholder={searchLabel} maxLength={120} spellCheck="false"
        autoComplete="off" onChange={e=>setTerm(e.target.value)}
        onKeyDown={e=>{
          if(e.nativeEvent.isComposing)return;
          if (e.key==='Escape') setTerm('');
          if (e.key==='ArrowDown'||e.key==='Enter') {
            e.preventDefault();
            if(e.key==='Enter'){
              if(failed){retry();return;}
              if(pending || !query || (filter==='all' && query.length<2))return;
              const target=searchTarget({shown,query,pending,failed});
              if(target)select(target);
            }
            list.current?.querySelector('.choose')?.focus();
          }
        }}/>
      {term && <button onClick={()=>{setTerm('');input.current.focus();}} aria-label="Clear city search"><Glyph name="close"/></button>}
    </div>
    <div className="map-wrap">
      <PixelMap places={shown} active={active} records={data} onTune={select} imperial={imperial}
        highlight={hover&&shown.some(p=>same(p,hover))?hover:null}/>
      <div className="legend">
        <span className="day"><Glyph name="baseline-circle" size={13}/>Day</span>
        <span className="night"><Glyph name="baseline-circle" size={13}/>Night</span>
        <span className="tuned"><Glyph name="baseline-circle" size={13}/>Tuned</span>
      </div>
    </div>
    <div className="directory sunken" role="group" aria-label="City stations" ref={list}
      onMouseLeave={()=>setHover(null)} onBlur={()=>setHover(null)}
      onKeyDown={e=>{
        if (!['ArrowDown','ArrowUp'].includes(e.key)) return;
        const row=e.target.closest('.station');
        if (!row) return;
        e.preventDefault();
        const to=e.key==='ArrowDown'?row.nextElementSibling:row.previousElementSibling;
        if(to)to.querySelector('.choose')?.focus();
        else if(e.key==='ArrowUp')input.current.focus();
      }}>
      {count===0 && <div className="empty" role="status">
        <Glyph name={filter==='pins'?'star':'radio-signal'} size={28}/>
        <p>{msg}</p>
        {failed ? <button className="raised" onClick={retry}>Retry</button> :
          !pending && <button className="raised" onClick={clear}>Show all cities</button>}
      </div>}
      {shown.map(p=>{
        const k=placeKey(p), record=data[k], w=record?.weather;
        const isCurrent=same(p,active);
        const status=record?.status;
        const details=query||regional.has(p)?regionLabel(p):p.country;
        const local=status==='stale'?'Last reading':localTime(minute*60000,p.tz);
        const liveReading=simulated&&isCurrent&&status==='live';
        const condition=(status==='live'?weatherScore(w).title:status==='offline'?'No data':status==='stale'?'Last reading':status==='loading'?'Loading…':'');
        return <div key={k} className={'station'+(isCurrent?' listening':'')}
          onMouseEnter={()=>setHover(p)} onFocus={()=>setHover(p)}>
          <button className="choose" aria-current={isCurrent?'true':undefined}
            aria-label={['Tune to '+p.name,regionLabel(p),liveReading&&'Live weather',condition,
              w&&temperature(w,imperial),status!=='stale'&&local!=='—'&&local].filter(Boolean).join(', ')}
            title={[details,condition].filter(Boolean).join(' · ')} onClick={()=>select(p)}>
            <span className="station-icon"><Glyph name={w?iconFor(w):'radio-signal'} size={23}/></span>
            <span className="city-name"><b>{p.name}</b><small>{details}</small></span>
            <span className="reading"><b>{liveReading&&<small className="live-reading">Live </small>}{w?temperature(w,imperial):condition||'Tune in'}</b><small>{local}</small></span>
          </button>
          <Pin {...{pins,togglePin}} place={p}/>
        </div>;
      })}
      {count>0&&(pending||failed)&&<p role="status" className="search-state">{msg}
        {failed&&<button className="raised" onClick={retry}>Retry</button>}</p>}
    </div>
    {unavailable&&<div className="world-warning">{noLive?'Live weather isn’t available.':'Some cities don’t have a current reading.'}<button aria-label="Retry weather updates" onClick={()=>refresh()}>Retry</button></div>}
  </Frame>;
}
export const WorldTuner=memo(Tuner);
