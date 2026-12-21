import {useEffect, useLayoutEffect, useMemo, useState, useRef} from 'react';
import {Dialog, Glyph, regionLabel} from './Controls.jsx';
import {placeKey} from './discovery.js';
import {same, mapPoint, hitStations} from './stations.js';
import {labelPosition, overLabel} from './map-label.js';
import {temperature} from './tuner.js';
import grid from './land.json';

// Cells are a projected raster of Natural Earth. Band and coastline colors
// give the coasts a crisp edge without needing downloaded map tiles.
function Earth() {
  const canvas = useRef(null);
  useEffect(() => {
    const node = canvas.current;
    const context = node.getContext('2d');
    const paint = () => {
      const ratio = window.devicePixelRatio || 1;
      const w = node.width = Math.round(node.clientWidth*ratio);
      const h = node.height = Math.round(node.clientHeight*ratio);
      const dx=w/grid[0].length, dy=h/grid.length;
      if (!w || !h) return;
      const sea = context.createLinearGradient(0,0,0,h);
      sea.addColorStop(0,'#100c32');
      sea.addColorStop(.52,'#181550');
      sea.addColorStop(1,'#100d35');
      context.fillStyle = sea;
      context.fillRect(0,0,w,h);
      context.fillStyle = '#665ee22b';
      for(let x=2; x<184; x+=15) context.fillRect(Math.round(dx*x),0,ratio,h);
      for(let y=4; y<76; y+=15) context.fillRect(0,Math.round(dy*y),w,ratio);
      const gutter=Math.min(Math.round(.7*ratio),Math.floor(Math.min(dx,dy)*.28));
      grid.forEach((line,y) => {
        for(let x=0; x<line.length;x++) {
          if (line[x]!=='1') continue;
          const left=Math.round(x*dx),top=Math.round(y*dy);
          const edge=line[x-1]!=='1'||line[x+1]!=='1'||grid[y+1]?.[x]!=='1'||grid[y-1]?.[x]!=='1';
          const band=Math.sin(x*.07+y*.12)*3.5+Math.cos(y*.18)*2;
          context.fillStyle = 'hsl('+ (248 + band) +' 69% '+ (edge?67:56+band) +'%)';
          context.fillRect(left,top,Math.round((x+1)*dx)-left-gutter,Math.round((y+1)*dy)-top-gutter);
        }
      });
    };
    const ro = new ResizeObserver(paint);
    ro.observe(node);
    paint();
    return () => ro.disconnect();
  },[]);
  return <canvas ref={canvas} aria-hidden="true"/>;
}

export default function PixelMap({places,active,onTune,records,imperial,highlight}) {
  const [pointer,setPointer] = useState(null);
  const [choices,showChoices] = useState(null);
  const [cursor,setCursor] = useState(-1);
  const label = useRef(null);
  const pressedLabel = useRef(false);
  const points = useMemo(()=>places.map(mapPoint),[places]);
  const index=places.findIndex(p=>same(p,active));
  const focusIndex = cursor < 0 ? -1 : Math.min(cursor,places.length-1);
  const selected = places[focusIndex] || pointer || highlight || places[index];
  const tag = useMemo(()=>selected && mapPoint(selected),[selected]);
  const reading = records[placeKey(selected)];
  useLayoutEffect(()=>{
    const node=label.current;
    if(!node) return;
    const map=node.parentElement;
    const place=()=>{
      const {left,top}=labelPosition(tag,points,map.getBoundingClientRect(),node.getBoundingClientRect());
      node.style.left=left+'px';
      node.style.top=top+'px';
    };
    place();
    const observer=new ResizeObserver(place);
    observer.observe(map);
    observer.observe(node);
    return ()=>observer.disconnect();
  },[points,tag]);
  function hits(e) {
    const r=e.currentTarget.getBoundingClientRect();
    return hitStations(places,r.width,r.height,e.clientX-r.left,e.clientY-r.top);
  }
  function activate(e) {
    // A press can move focus (and the label) before the click arrives.
    if (pressedLabel.current || overLabel(e,label.current)) return;
    const near = hits(e);
    if (!near.length) return;
    setCursor(-1);
    setPointer(null);
    const fmt = e.nativeEvent.pointerType;
    // Nearby cities can share a pixel even on a wide desktop. Offer both
    // in a chooser, just as we do when touch targets overlap on a phone.
    const overlapping=near.filter(p=>{
      const a=mapPoint(near[0]), b=mapPoint(p);
      return Math.hypot((a.x-b.x)*e.currentTarget.clientWidth,(a.y-b.y)*e.currentTarget.clientHeight)<10;
    });
    if (near.length>1 && (fmt==='touch'||fmt==='pen'||matchMedia('(pointer: coarse)').matches)) showChoices(near);
    else if (overlapping.length>1) showChoices(overlapping);
    else onTune(near[0]);
  }
  function key(e) {
    const size=places.length;
    if(!size) return;
    let n = focusIndex < 0 ? Math.max(index,0) : focusIndex;
    switch(e.key) {
      case 'ArrowDown':case 'ArrowRight':n=(n+1)%size;break;
      case 'ArrowLeft':case 'ArrowUp':n=(n-1+size)%size;break;
      case 'End': n=size-1;break;
      case 'Home': n=0;break;
      case ' ':case 'Enter': onTune(places[n]);break;
      default:return;
    }
    setPointer(null);
    setCursor(n);
    e.preventDefault();
  }
  return <div className="map-field sunken">
    <span id="map-keys" hidden>Use the arrow keys to browse cities. Press Enter or Space to tune in.</span>
    <div className="map" tabIndex={places.length?0:-1} role="listbox"
      aria-label="Station map" aria-describedby="map-keys"
      aria-activedescendant={focusIndex>=0?'station-'+focusIndex:undefined}
      onKeyDown={key} onFocus={e=>{if(e.currentTarget.matches(':focus-visible'))setCursor(Math.max(index,0));}}
      onBlur={()=>setCursor(-1)} onClick={activate}
      onPointerDown={e=>{pressedLabel.current=overLabel(e,label.current);}}
      onPointerMove={e=>{if(e.pointerType==='mouse'&&!overLabel(e,label.current))setPointer(hits(e)[0]||null);}}
      onPointerLeave={()=>setPointer(null)}>
      <Earth/>
      {tag&&<div className="tuner-sight" aria-hidden="true" style={{left:tag.x*100+'%',top:tag.y*100+'%'}}/>}
      {places.map((p,i)=>{
        const pt=points[i], r=records[placeKey(p)];
        const status=r?.status!=='live'?'muted':r.weather.day?'day':'night';
        const readingLabel=r?.status==='live'?(r.weather.day?'Day':'Night'):
          r?.status==='stale'?'Last reading':r?.status==='loading'?'Loading weather':r?.status==='offline'?'Weather unavailable':'';
        return <span key={placeKey(p)} id={'station-'+i} role="option" aria-selected={index===i}
          aria-label={[p.name,regionLabel(p),readingLabel,r?.weather&&temperature(r.weather,imperial)].filter(Boolean).join(', ')} className={'city-dot '+status+(same(p,selected)?' selected':'')}
          style={{left:pt.x*100+'%',top:pt.y*100+'%'}}>
          <Glyph name="baseline-circle" size={index===i?18:13}/>
        </span>;
      })}
      {selected && <div ref={label} className="map-tag" aria-hidden="true">
        <b>{selected.name}</b>{reading?.status==='live' && <span>{temperature(reading.weather,imperial)}</span>}
      </div>}
    </div>
    {choices && <Dialog title="Choose a city" close={()=>showChoices(null)}>
      <div className="which-city">{choices.map(p=><button className="raised" key={placeKey(p)}
        onClick={()=>{showChoices(null);onTune(p);}}>{p.name}, {regionLabel(p)}</button>)}</div>
    </Dialog>}
  </div>;
}
