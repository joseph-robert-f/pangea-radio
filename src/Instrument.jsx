import {memo, useLayoutEffect, useRef, useState} from 'react';
import {Glyph,Frame,Fader,useTransportOffscreen} from './Controls.jsx';
import {Pin} from './WorldTuner.jsx';
import {iconFor} from './stations.js';
import {temperature,elapsed,layers,styles} from './tuner.js';
import {stationStatus} from './views.js';
import Spectrum from './Spectrum.jsx';
import ScoreCanvas from './ScoreCanvas.jsx';
import './instrument.css';

const sensorIcons={temp:'baseline-thermostat',wind:'wind',rain:'drop',snow:'snowflake',cloud:'cloud',humidity:'drop-half'};
const sensorLabels={temp:'Temp',wind:'Wind',rain:'Rain',snow:'Snow',cloud:'Clouds',humidity:'Humidity'};
const colors=['#9caaeb','#96f4a3','#ffe575','#50edf5','#ff9eae','#bca1ff','#76c0ff'];

// A static routing diagram, recalculated only when its targets or layout change.
// Light levels at its terminals come from the same channel meters as the mixer.
const Connections=memo(function Connections({area,signal}){
  const ref=useRef(null);
  useLayoutEffect(()=>{
    const canvas=ref.current, root=area.current;
    if(!canvas||!root||!signal)return;
    function draw(){
      const target=root.querySelector('[data-sensor="'+signal.id+'"]');
      if(!target||!target.offsetWidth)return;
      const rect=canvas.getBoundingClientRect(),scale=Math.min(window.devicePixelRatio||1,2);
      const ctx=canvas.getContext('2d');
      if(!ctx||!rect.width)return;
      canvas.width=Math.round(rect.width*scale); canvas.height=Math.round(rect.height*scale);
      ctx.scale(scale,scale);
      const pos=node=>{const b=node.getBoundingClientRect();return b.left+b.width/2-rect.left;};
      const end=rect.height;
      const start=pos(target);
      ctx.strokeStyle='#90fabd';ctx.lineWidth=1.5;ctx.shadowBlur=4;ctx.shadowColor='#1aff9d';
      ctx.beginPath();
      for(const i of signal.layers){
        const output=root.querySelector('[data-output="'+i+'"]');
        if(!output) continue;
        const x=pos(output);
        ctx.moveTo(start,end);ctx.lineTo(start,end*.55);ctx.lineTo(x,end*.55);ctx.lineTo(x,0);
      }
      ctx.stroke();
    }
    const ro=new ResizeObserver(draw);
    ro.observe(root);ro.observe(canvas);draw();
    return ()=>ro.disconnect();
  },[area,signal]);
  return <canvas className="routing" aria-hidden="true" ref={ref}/>;
});

function SignalPanel({station,radio:r,selected,onSelect,w,open}) {
  const root=useRef(null);
  const active=w&&station.signals.find(s=>s.id===selected);
  const keys=['temp','wind','cloud','humidity',w?.snow>0?'snow':'rain'];
  const inputs=keys.map(id=>station.signals.find(s=>s.id===id)).filter(Boolean);
  return <section ref={root} className="signal-bay" aria-label="Music layers and weather">
    <div className="light-bank" aria-label="Channel activity" role="group">
      {layers.map((name,i)=>{
        const on=r.levels[i]>0 && (r.solo==null||i===r.solo);
        const peak=r.playing&&!r.muted&&on?r.meters[i]||0:0;
        return <span key={name} className="channel" data-output={i} data-off={!on}
          data-linked={active?.layers?.includes(i)||false} style={{'--led-color':colors[i]}}>
          <i aria-hidden="true"><b style={{transform:'scaleX('+Math.min(1,Math.sqrt(peak))+')'}}/></i>
          <span>{name}{!on&&<span className="player-sr"> muted</span>}</span>
        </span>;
      })}
    </div>
    {w&&inputs.length>0&&<>
      <div className="bridge">{active&&inputs.includes(active)&&<Connections area={root} signal={active}/>}</div>
      <div className="sensors" role="group" aria-label="How the weather affects the music">
        {inputs.map(s=><button key={s.id} data-sensor={s.id} aria-pressed={selected===s.id}
          aria-label={s.label+', '+s.value+', '+s.effect.toLowerCase()} onClick={()=>onSelect(selected===s.id?null:s.id)} title={s.label+' · '+s.effect}>
          <Glyph name={sensorIcons[s.id]} size={18}/>
          <span className="sensor-label">{sensorLabels[s.id]}</span><b>{s.value}</b>
        </button>)}
      </div>
    </>}
    {!w&&<button className="standby-cta" aria-haspopup="dialog" onClick={()=>open('presets')}>Weather presets <Glyph name="chevron-right"/></button>}
  </section>;
}

function Transport({r,style,changeStyle,open,preset,immersive}) {
  return <div className="transport">
    <button className="raised play" onClick={r.toggle}>
      <Glyph name={r.playing||r.loading?'baseline-pause':'baseline-play-arrow'} size={27}/>
      {r.loading?'Stop':r.playing?'Pause':'Play'}
    </button>
    <div className="volume">
      <button aria-label={r.muted?'Unmute':'Mute'} title={r.muted?'Unmute':'Mute'} onClick={r.toggleMute}><Glyph name={r.muted?'volume-x':'volume-2'} size={23}/></button>
      <Fader label="Volume" value={r.muted?0:r.volume} change={r.setVolume}/>
      <span>{r.muted?0:Math.round(r.volume*100)}%</span>
    </div>
    <div className="genres" role="group" aria-label="Music style">
      {styles.map(([id,name])=><button key={id} className="raised" aria-pressed={style===id}
        onClick={()=>changeStyle(id)}>{name}</button>)}
    </div>
    {!immersive&&<div className="tools">
      <button className="raised" aria-haspopup="dialog" onClick={()=>open('mix')}><Glyph name="sliders" size={20}/>Mixer</button>
      <button className="raised" aria-pressed={!!preset} aria-haspopup="dialog" onClick={()=>open('presets')}><Glyph name="cloud-sun" size={20}/>Presets</button>
    </div>}
  </div>;
}

function StageActions({onBack,r}) {
  const offscreen=useTransportOffscreen();
  const label=r.loading?'Stop':r.playing?'Pause':'Play';
  const [full,setFull]=useState(false);
  const [failed,setFailed]=useState(false);
  useLayoutEffect(()=>{
    const sync=()=>setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange',sync);sync();
    return ()=>document.removeEventListener('fullscreenchange',sync);
  },[]);
  const toggle=async()=>{
    try {
      if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { setFailed(true); }
  };
  return <div className="stage-actions">
    {offscreen&&<button className="stage-toggle" onClick={r.toggle} aria-label={label}>
      <Glyph name={r.playing||r.loading?'baseline-pause':'baseline-play-arrow'} size={22}/><span>{label}</span>
    </button>}
    {document.fullscreenEnabled&&!failed&&<button aria-label={full?'Exit fullscreen':'Enter fullscreen'} title={full?'Exit fullscreen':'Enter fullscreen'} onClick={toggle}>
      <Glyph name={full?'baseline-fullscreen-exit':'baseline-fullscreen'} size={26}/>
    </button>}
    <button onClick={onBack} aria-label="Exit performance"><Glyph name="close" size={21}/> Exit</button>
  </div>;
}

export default function Instrument({view,station,weather,radio:r,place,pins,togglePin,style,changeStyle,open,preset,reading,w,score,
  clock,imperial,live,source,selected,onSelect,onBack,onStage,showSignals,searchCities}){
  const immersive=view==='performance';
  const loc=place?.name || 'Finding your city…';
  const condition=preset?weather.presetName:reading.weather?score.title:'Standby';
  const count=r.levels.filter((level,i)=>level>0&&(r.solo==null||r.solo===i)).length;
  const muted=r.muted||!count;
  const state=r.loading?'Starting':!r.playing?'Paused':muted?'Muted':'Playing';
  const active=w&&station.signals.find(s=>s.id===selected);
  const chord=r.playing&&r.chord!=='—'?r.chord:null;
  const hue=!w?167:score.snow>.1?197:score.rain>0?195:w.day?(score.heat>.45?83:143):175;
  const message=!count ? 'All layers muted' : '';
  const status=<div className="transport-status" data-active={r.playing&&!muted}><span>{state}</span><time>{elapsed(r.seconds)}</time></div>;
  return <Frame name={<><Glyph name="radio-tower" size={20}/>{immersive?'Pangea Radio':'Radio player'}</>} type="player" id="player" tabIndex={-1}
    extra={<div className="player-actions">{status}{immersive?<StageActions onBack={onBack} r={r}/>:
      <button className="stage-link" onClick={onStage} aria-label="Performance mode" title="Performance mode"><Glyph name="baseline-fullscreen" size={23}/><span>Performance</span></button>}</div>}>
    <div className="instrument sunken" style={{'--sky':hue,'--halo':.1+.11*score.bright}}>
      <div className="receivers">
        <section className="tuned-city" aria-label="Current station">
          <div className="source">
            <Glyph name="radio-signal" size={20}/>
            <span>{stationStatus[weather.status]}</span>
            {place&&<span className="source-place">{source==='fallback'?'Default city':source==='auto'?'Estimated city':place.country}</span>}
          </div>
          <div className="city-line" aria-live="polite">
            <h2 className={loc.length>15?'long-name':loc.length>11?'medium-name':''}>
              {immersive||!place ? loc :
                <button type="button" className="city-search" onClick={searchCities} aria-controls="tuner"
                  aria-label={loc+', search cities'}><span>{loc}</span><Glyph name="chevron-down" size={20}/></button>}
            </h2>
            {place&&<Pin {...{place,pins,togglePin}}/>}
          </div>
          <div className="location-meta">
            <button aria-haspopup="dialog" onClick={()=>open(preset?'presets':'weather')} title={preset?'Weather presets':'Weather details'}>
              <Glyph name={iconFor(w)} size={23}/><span>{condition}{w?' · '+temperature(w,imperial):''}</span><Glyph name="chevron-down" size={15}/>
            </button>
            <span className="local-clock"><Glyph name="clock" size={18}/>{clock}</span>
          </div>
          <div className={'bars'+(muted?' quiet':'')}>
            <Spectrum analyser={r.analyser} playing={r.playing&&!muted} weather={w}/>
          </div>
          <div className="timbre">
            <b>{r.bpm} BPM{r.playing&&r.bpm!==score.bpm&&<small>
              <span aria-hidden="true"> → </span><span className="player-sr"> Target </span>{score.bpm}<span className="player-sr"> BPM</span>
            </small>}</b>
            <span>Key {score.key}</span>{chord&&<span className="harmony"><span className="player-sr">Chord </span>{chord}</span>}
          </div>
        </section>
        <section className="sequencer" aria-label="Score">
          <div className="note-key" role="group" aria-label="Instruments">
            <span className="lead-marker"><i/> <em>City</em> {station.lead}</span>
            <span className="reply-marker"><i/> <em>Weather</em> {station.reply}</span>
          </div>
          <div className="scope-bay"><ScoreCanvas radio={r} {...{weather,score,view}}/></div>
          <div className="timeline">
            <span>{!r.playing?'Score preview':muted?'Muted':r.bar>=0?'Bar '+String(r.bar%24+1).padStart(2,'0')+' / 24':'Tuning'}</span>
            <div aria-hidden="true">{Array.from({length:24},(_,i)=><i key={i} data-lit={r.playing&&!muted&&r.bar>=0&&i===r.bar%24}/>)}</div>
            <span>{count} {count===1?'layer':'layers'}</span>
          </div>
        </section>
      </div>
      <SignalPanel {...{station,selected,onSelect,w,open}} radio={r}/>
    </div>
    {active&&<div className="signal-summary">
      <span role="status"><strong>{active.label} · {active.effect}</strong> {active.insight}</span>
      {!immersive&&<button aria-label={'Details about '+active.label.toLowerCase()} onClick={()=>showSignals(active.id)}>Details <Glyph name="chevron-right" size={17}/></button>}
      <button className="stop-trace" aria-label="Close weather details" onClick={()=>onSelect(null)}><Glyph name="close" size={19}/></button>
    </div>}
    <Transport {...{r,style,changeStyle,open,preset,immersive}}/>
    {(!!r.error || !!message || !!preset) && <div className="cue field">
      {r.error ? <span role="alert">{r.error}</span> : message && <span role="status">{message}</span>}
      {!count && <button aria-haspopup="dialog" onClick={()=>open('mix')}>Open mixer</button>}
      {!!preset && <button onClick={live}>Use city weather</button>}
    </div>}
  </Frame>;
}
