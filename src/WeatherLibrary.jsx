import {useState} from 'react';
import {Dialog,Glyph} from './Controls.jsx';
import {profiles} from './profiles.js';
import {presetList,temperature} from './tuner.js';
import {stationStatus} from './views.js';

import './library.css';

const groups=[
  ['Skies',['clear','hot','cold','clouds','overcast','fog']],
  ['Wind',['breeze','wind']],
  ['Rain',['drizzle','rain','showers','downpour']],
  ['Snow & storms',['snow','storm']]
];
export default function WeatherLibrary({preset,select,close,place,imperial,reading,radio,bank}) {
  const selected=presetList[preset-1];
  const [day,setDay]=useState(selected?.day??reading.weather?.day??1);
  const city=place?.name||'Your city';
  const condition=selected ? selected.name+' preset' : stationStatus[reading.status];
  const action=radio.loading?'Stop':radio.playing?'Pause':'Play';
  const message=radio.error || (radio.muted ? 'Unmute on Radio to listen.' : !radio.levels.some(Boolean) ? 'Turn on a layer in the mixer.' :
    bank.failed ? 'Standby melody' : radio.loading ? 'Starting…' : '');
  return <Dialog title="Weather presets" close={close} wide>
    <div className="sim-picker">
      <div className="sim-mode" role="group" aria-label="Time of day">
        {[[1,'Day','sun'],[0,'Night','moon-stars']].map(([value,name,icon])=>
          <button className="raised" key={value} aria-pressed={day===value}
            onClick={()=>setDay(value)}><Glyph name={icon}/>{name}</button>)}
      </div>
      <div className="sim-scroll sunken">
        {groups.map(([label,families])=><section key={label} aria-label={label}>
          <h3>{label}</h3>
          {profiles.filter(p=>p.day===day && families.includes(p.family)).map(p=>
            <button key={p.id} className="sim-row" aria-pressed={selected===p} onClick={()=>select(presetList.indexOf(p)+1)}>
              <Glyph name={p.icon} size={21}/><b>{p.name}</b>
              <span>{temperature(p.weather,imperial)}</span><small><Glyph name={selected===p?'audio-waveform':'baseline-play-arrow'} size={18}/></small>
            </button>)}
        </section>)}
      </div>
      <div className="sim-actions">
        <p role="status">{[city,condition,message].filter(Boolean).join(' · ')}</p>
        <button className="raised sim-play" onClick={radio.toggle} aria-label={action+' radio'}>
          <Glyph name={radio.playing||radio.loading?'baseline-pause':'baseline-play-arrow'}/>{action}</button>
        {selected&&<button className="raised" onClick={()=>{select(0);close();}}>Use city weather</button>}
      </div>
    </div>
  </Dialog>;
}
