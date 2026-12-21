import {memo, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {Glyph} from './Controls.jsx';
import {createExamples} from './examples.js';
import {cityPhrase} from './music.js';
import {elapsed, temperature} from './tuner.js';
import {iconFor} from './stations.js';
import {voices, exampleGuide} from './views.js';

// A printed two-bar score, not an activity meter. The notes are the written
// pattern, before the synth adds ornaments, rests, swing and echoes.
const Phrase = memo(function Phrase({layer,weather,active,deck}) {
  const line = useRef(null);
  const city = cityPhrase(weather);
  const notes = layer===2
    ? city.notes.map((pitch,i)=>[city.ticks[i],pitch,(city.ticks[i+1]??28)-city.ticks[i]])
    : weather.arrangement?.answer?.map(([tick,pitch,,length])=>[tick,pitch,length*4]) || [];
  const pitches = notes.map(n=>n[1]);
  const high = Math.max(...pitches), low = Math.min(...pitches);
  useEffect(()=>{
    if (!active || !line.current) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let frame;
    const draw=()=>{
      if (reduced.matches || !line.current) return;
      line.current.style.left=100*(deck.current?.progress()||0)+'%';
      frame=requestAnimationFrame(draw);
    };
    const toggle=()=>{cancelAnimationFrame(frame);draw();};
    reduced.addEventListener('change',toggle);
    draw();
    return ()=>{cancelAnimationFrame(frame);reduced.removeEventListener('change',toggle);};
  },[active,deck]);
  if (!notes.length) return null;
  return <div className="phrase" role="img" aria-label={voices[layer]+', '+notes.length+' written notes in two bars.'}>
    {notes.map(([tick,pitch,length],i)=>
      <span key={i} style={{
        left:100*tick/32+'%', width:100*Math.min(32-tick,Math.max(.7,length-.3))/32+'%',
        top:high===low?'50%':(10+80*(high-pitch)/(high-low))+'%'
      }}/>)}
    {active&&<i ref={line}/>}
  </div>;
});

export default function Examples({skyline,station,radio,weather,score,place,w,imperial,expired,bank}) {
  const [example,report] = useState({layer:null});
  const deck = useRef(null);
  const volume = radio.muted ? 0 : radio.volume;
  // These sounds use the listener's main volume and mute. Each isolated
  // instrument has its own level, so a demo never rewrites a saved fader.
  useLayoutEffect(()=>{
    const stop=()=>deck.current?.stop();
    window.addEventListener('pagehide',stop);
    return ()=>{
      window.removeEventListener('pagehide',stop);
      deck.current?.dispose();
      deck.current=null;
    };
  },[]);
  useLayoutEffect(()=>{ deck.current?.setVolume(volume); },[volume]);
  useLayoutEffect(()=>{ if (expired) deck.current?.stop(); },[expired]);
  useLayoutEffect(()=>{
    deck.current?.stop();
  },[weather.city,weather.lat,weather.lon,weather.style,weather.arrangement?.id,weather.presetName]);

  function listen(layer) {
    if (example.layer===layer) return deck.current.stop();
    radio.pauseForExample(() => {
      // Play can also come from a station selection or the compact player.
      // Silence any fading clip before the radio starts on that same tap.
      deck.current?.setVolume(0);
      deck.current?.stop();
    });
    deck.current??=createExamples(report);
    deck.current.play(layer,weather,volume);
  }

  const resume=radio.resumeSuggested&&!expired;
  function returnToRadio(event) {
    if (resume && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey)
      radio.playStation();
  }

  const condition=w ? weather.presetName||score.title : 'Standby';
  const cue=w && weather.arrangement?.cue;
  const current=example.layer;
  const {waiting,status}=exampleGuide({weather,bank,place,radio,example});
  const seconds=Math.round(480/score.bpm);
  return <section className="examples" aria-labelledby="example-heading">
    <header className="example-caption">
      {skyline}
      <h2 id="example-heading"><Glyph name="map-pin" size={24}/>{place?.name||'Finding your city…'}</h2>
      <span className="example-sky"><Glyph name={iconFor(w)} size={21}/>{condition}{w&&' · '+temperature(w,imperial)}</span>
      <span className="example-source">{station.status}</span>
    </header>
    {station.notice&&<p className="about-notice">{station.notice}</p>}
    <div className="voice-pair" role="group" aria-label="Two-bar clips">
      {[2,3].map(layer=>{
        const chosen=current===layer;
        const title=voices[layer], city=layer===2;
        const instrument=city?station.lead:station.reply;
        return <div key={layer} className={'voice '+(city?'call':'answer')} data-playing={chosen}>
          <div className="voice-info">
            <h3>{title}</h3>
            <p>{instrument}</p>
          </div>
          <Phrase {...{layer,weather,deck}} active={chosen&&!example.loading}/>
          <button type="button" onClick={()=>listen(layer)}
            aria-label={(chosen?'Stop ':'Listen to ')+title.toLowerCase()}
            aria-describedby="example-rule" disabled={!chosen&&(waiting||radio.muted||expired)}>
            <Glyph name={chosen?'baseline-square':'baseline-play-arrow'} size={21}/>
            {chosen?'Stop':'Listen'}<small aria-hidden="true">{!waiting&&!chosen&&seconds+'s'}</small>
          </button>
          {!city && cue && <p className="voice-desc">{cue}</p>}
        </div>;
      })}
    </div>
    <div className="guide-status">
      <span className="station-state"><Glyph name="radio-tower" size={19}/>{radio.loading?'Connecting':radio.playing?(radio.muted||!radio.levels.some(Boolean)?'Radio muted':'Radio on'):'Radio paused'} <time>{elapsed(radio.seconds)}</time></span>
      <span role="status" id="example-rule">
        {status}
      </span>
      {radio.muted&&<button onClick={radio.toggleMute}><Glyph name="volume-x"/>Unmute</button>}
      <a href="#radio" onClick={returnToRadio}><Glyph name={resume?'baseline-play-arrow':'arrow-left'} size={17}/>
        {resume?'Resume radio':'Back to Radio'}</a>
    </div>
  </section>;
}
