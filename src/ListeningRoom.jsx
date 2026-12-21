import { useEffect, useMemo, useState } from 'react';
import { Frame, Glyph, Fader } from './Controls.jsx';
import { cityPhrase } from './music.js';
import { profiles, peekArrangement } from './profiles.js';
import { stations } from './discovery.js';
import { layers, elapsed } from './tuner.js';
import Spectrum from './Spectrum.jsx';
import { useRoomAudio } from './room-audio.js';
import './room.css';

const styles = { ambient: 'Ambient', lofi: 'Lo-fi', minimal: 'Minimal' };
const labels = ['A', 'B', 'X'];
const seed = 4242;
const cities = [...stations].sort((a, b) => a.name.localeCompare(b.name, 'en'));
const profileOptions = [1, 0].map(day =>
  <optgroup key={day} label={day ? 'Day' : 'Night'}>
    {profiles.filter(p => p.day === day).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
  </optgroup>
);
const noteCache = new Map();

function initialSamples() {
  return ['clear-day', 'rain-day'].map(id => ({
    city: stations[0], profile: profiles.find(p => p.id === id), style: 'ambient',
  }));
}

function Choices({ label, values, value, onChange, disabled }) {
  return <div className="room-choices" role="group" aria-label={label}>
    {Object.entries(values).map(([id, name]) =>
      <button key={id} className="raised" disabled={disabled} aria-pressed={value === id}
        onClick={() => onChange(id)}>{name}</button>)}
  </div>;
}

function Slot({ item, index, active, listen, change, disabled }) {
  const label = labels[index];
  return <section className={'room-slot' + (active ? ' room-active' : '')} aria-label={'Sample ' + label}>
    <div className="room-slot-head">
      <h3><span>{label}</span>Sample {label}</h3>
      <button onClick={listen} className="raised"><Glyph name="baseline-play-arrow" />Listen {label}</button>
    </div>
    <div className="room-inputs">
      <label>City<select className="sunken" disabled={disabled} value={item.city.name}
        aria-label={'City ' + label} onChange={e => change('city', cities.find(p => p.name === e.target.value))}>
        {cities.map(p => <option key={p.name}>{p.name}</option>)}
      </select></label>
      <label>Weather<select className="sunken" disabled={disabled} value={item.profile.id}
        aria-label={'Weather ' + label} onChange={e => change('profile', profiles.find(p => p.id === e.target.value))}>
        {profileOptions}
      </select></label>
      <label>Style<select className="sunken" disabled={disabled} value={item.style}
        aria-label={'Style ' + label} onChange={e => change('style', e.target.value)}>
        {Object.entries(styles).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
    </div>
  </section>;
}

function Notes({ sample, label }) {
  const key = 'pangea.room.notes.v1.' + sample.identity;
  const [entry, setEntry] = useState(() => {
    if (noteCache.has(key)) return noteCache.get(key);
    try {
      const { rating, text } = JSON.parse(localStorage.getItem(key));
      if (Number.isInteger(rating) && rating >= 0 && rating <= 5 && typeof text === 'string')
        return { rating, text };
    } catch { /* Empty or blocked storage. */ }
    return { rating: 0, text: '' };
  });

  function record(change) {
    const updated = { ...entry, ...change };
    noteCache.set(key, updated);
    try {
      localStorage.setItem(key, JSON.stringify({ rating: updated.rating, text: updated.text }));
      updated.saved = true;
    } catch { updated.saved = false; }
    setEntry(updated);
  }

  return <Frame type="room-notes" name={<><Glyph name="star" />Listening notes · {label}</>}>
    <p>{sample.city.name} · {sample.profile.name} · {styles[sample.style]} · {sample.original ? 'Original' : 'New'}</p>
    <div className="room-rating" role="group" aria-label="Rate this arrangement">
      {[1,2,3,4,5].map(n => <button key={n} aria-label={n + (n === 1 ? ' star' : ' stars')}
        aria-pressed={entry.rating === n} onClick={() => record({ rating: entry.rating === n ? 0 : n })}>
        <Glyph name={entry.rating >= n ? 'baseline-star' : 'star'} size={26} />
      </button>)}
      <span>{entry.rating ? entry.rating + '/5' : ''}</span>
    </div>
    <textarea className="sunken" aria-label="Notes for this arrangement" rows="2" maxLength="1200"
      placeholder="What did you hear?" value={entry.text}
      onChange={e => record({ text: e.target.value })} />
    <p role="status" className="room-caption">{entry.saved === false ? 'Storage unavailable. Notes last until you leave.' :
      entry.saved ? 'Saved on this device' : 'Ratings and notes save on this device.'}</p>
  </Frame>;
}

function makeSamples(items,engine,muted,solo) {
  const levels=layers.map((_,i)=>Number(!muted.includes(i)&&(solo<0 || solo===i)));
  return items.map(item=>{
    const identity=[engine,item.city.name,item.profile.id,item.style,seed].join('_');
    return {...item,original:engine==='original',seed,levels,identity,key:identity+'_'+levels.join('')};
  });
}

function sessionRequest(samples, index, trial) {
  const sample = samples[index === 2 ? trial.answer : index];
  return { sample, pair: trial ? samples : null,
    id: [sample.key, index, trial?.number || 0].join('/') };
}

export default function ListeningRoom() {
  const [items, setItems] = useState(initialSamples);
  const [active, activate] = useState(0);
  const [lock, setLock] = useState('city');
  const [engine, setEngine] = useState('new');
  const [solo, setSolo] = useState(-1);
  const [muted, setMuted] = useState([]);
  const [trial, setTrial] = useState(null);
  const blind = !!trial && trial.guess == null;
  const samples = useMemo(()=>makeSamples(items,engine,muted,solo), [engine, items, muted, solo]);
  const request = useMemo(() => sessionRequest(samples, active, trial), [samples, active, trial]);
  const audio = useRoomAudio(request);
  const sample = request.sample;
  const same = samples[0].identity === samples[1].identity;
  const hidden = blind && active === 2;
  const state = audio.error ? 'Error' : audio.loading ? 'Rendering' : audio.playing ? 'Playing' :
    audio.elapsed === 14 ? 'Finished' : 'Paused';

  useEffect(() => {
    document.title = 'Listening room · Pangea Radio';
  }, []);

  function edit(index, field, value) {
    activate(index);
    setItems(old => old.map((item,i) => i === index || field === lock ? { ...item, [field]: value } : item));
  }

  function audition(profile) {
    const next=items.map((item,i)=>i===active||lock==='profile'?{...item,profile}:item);
    setItems(next);
    audio.hear(sessionRequest(makeSamples(next,engine,muted,solo),active,null));
  }

  function changeLock(next) {
    setLock(next);
    if (next === 'free') return;
    setItems(old => old.map((item, i) => {
      if (i === active) return item;
      const other = { ...item, [next]: old[active][next] };
      // Preserve a meaningful contrast when switching between the two locks.
      if (other.city === old[active].city && other.profile === old[active].profile && other.style === old[active].style) {
        if (next === 'profile') other.city = stations.find(city => city !== other.city);
        else other.profile = profiles.find(profile => profile !== other.profile);
      }
      return other;
    }));
  }

  function listen(index, round = trial) {
    activate(index);
    audio.hear(sessionRequest(samples, index, round));
  }

  function startTest() {
    const round = { answer: crypto.getRandomValues(new Uint8Array(1))[0] & 1, number: (trial?.number || 0) + 1 };
    setTrial(round);
    listen(2, round);
  }

  function endTest() {
    if (active === 2) activate(blind ? 0 : trial.answer);
    if (blind) audio.pause();
    setTrial(null);
  }

  function toggleMute(index) {
    if (solo === index) setSolo(-1);
    setMuted(old => old.includes(index) ? old.filter(i => i !== index) : [...old, index]);
  }

  const signature=useMemo(()=>cityPhrase({city:sample.city.name,lat:sample.city.lat,lon:sample.city.lon}).instrument,[sample.city]);
  const response=peekArrangement(sample.profile.id);
  const status = audio.error || (audio.silent && !blind ? 'This layer is silent in this take. Try the full mix.' :
    blind ? 'Listen to A, B and X. Which sample matches X?' :
    same ? 'Choose a different city, weather or style for a blind test.' :
    audio.loading ? 'Preparing a 14-second take. You can switch samples at any time.' :
    audio.level != null && audio.level < -22.05 ? 'This take plays a little quieter to prevent distortion.' :
    engine==='new' && response && !muted.length && solo<0 ?
      <><strong>{signature}</strong>{response.cue && ' · '+response.cue}</> :
    'Each take lasts 14 seconds. Switch between A and B to compare at matched volume.');

  return <main className="listening-room">
    <header className="room-brand">
      <div><img src="/pangea.png" alt="" width="62" height="62" /><h1>Pangea Radio</h1></div>
      <a href="./"><Glyph name="chevron-left" size={22} />Back to radio</a>
    </header>
    <Frame type="room-player" name={<><Glyph name="headphone" size={21} />Listening room</>}
      extra={<span className="room-led-label">{state}</span>}>
      <div className="room-display sunken">
        <div className="room-now">
          <div className="room-led-label"><span>Sample {labels[active]}</span> · {engine} engine</div>
          <h2>{hidden ? 'Mystery X' : sample.city.name}</h2>
          <div className="room-sky">
            <Glyph name={hidden ? 'headphone' : sample.profile.icon} size={22} />
            {hidden ? 'Identify by ear' : sample.profile.name + ' · ' + styles[sample.style]}
          </div>
        </div>
        <div className="room-tape">
          <div className="room-led-label"><span>Take {seed}</span><span>{elapsed(Math.floor(audio.elapsed))} / 00:14</span></div>
          {trial ? <div className="room-blind-sign" aria-hidden="true">A <i>◆</i> B <i>◆</i> X</div> :
            <div className="bars"><Spectrum playing={audio.playing && !audio.loading} analyser={audio.analyser} /></div>}
          <div className="room-progress" aria-hidden="true"><div style={{ width: audio.elapsed / 14 * 100 + '%' }} /></div>
        </div>
      </div>
      <div className="room-transport">
        <div className="room-play">
          <button className="play raised" onClick={audio.toggle}>
            <Glyph name={audio.playing ? 'baseline-pause' : 'baseline-play-arrow'} size={24} />
            {audio.playing ? 'Pause' : 'Play'}
          </button>
          <button className="raised" title="Restart sample" aria-label="Restart sample" onClick={() => listen(active)}>
            <Glyph name="refresh" size={20} />
          </button>
        </div>
        <div className="room-gain">
          <Glyph name={audio.volume ? 'volume-2' : 'volume-x'} size={22} />
          <Fader label="Volume" value={audio.volume} change={audio.setVolume} />
          <span>{Math.round(audio.volume * 100)}%</span>
        </div>
        <div className="room-ab" role="group" aria-label="Play sample">
          {labels.slice(0, trial ? 3 : 2).map((name, i) => <button key={name}
            className="raised" aria-label={'Play sample ' + name} aria-pressed={active === i}
            onClick={() => listen(i)}><Glyph name="baseline-play-arrow" />{name}</button>)}
        </div>
        <button className="raised room-test" disabled={!trial && same} onClick={trial ? endTest : startTest}>
          <Glyph name={trial ? 'close' : 'shuffle'} />{trial ? 'End test' : 'Blind test'}
        </button>
      </div>
      <div className={'field room-feedback' + (trial ? ' room-trial' : '')}>
        <span role={audio.error ? 'alert' : 'status'}>{trial && !blind ?
          (trial.guess === trial.answer ? 'Correct! ' : 'You guessed ' + labels[trial.guess] + '. ') +
          'X was ' + labels[trial.answer] + ' · ' + samples[trial.answer].city.name + ' · ' +
          samples[trial.answer].profile.name + ' · ' + styles[samples[trial.answer].style] : status}</span>
        {blind && <div>{['A','B'].map((label,i) =>
          <button className="raised" key={label} disabled={audio.loading || !!audio.error}
            onClick={() => setTrial({ ...trial, guess: i })}>Guess {label}</button>)}</div>}
        {trial && !blind && <button className="raised" onClick={startTest}>New round</button>}
      </div>
    </Frame>
    <Frame type="room-compare" name={<><Glyph name="globe" size={20} />Compare arrangements</>}
      extra={<span className="room-led-label">Simulated</span>}>
      <div className="room-switches">
        <Choices label="Lock settings" values={{ free: 'Free', city: 'Lock city', profile: 'Lock weather' }}
          value={lock} onChange={changeLock} disabled={!!trial} />
        <div><b>Engine</b><Choices label="Engine" values={{ new: 'New', original: 'Original' }}
          value={engine} onChange={setEngine} disabled={!!trial} /></div>
      </div>
      <div className="room-slots">
        {items.map((item,i) => <Slot key={i} item={item} index={i} active={active === i} disabled={!!trial}
          listen={() => listen(i)} change={(field,value) => edit(i, field, value)} />)}
      </div>
      {!trial&&<details className="room-catalog">
        <summary><Glyph name="keyboard-music" size={20}/>Browse all 28 presets<Glyph name="chevron-down"/></summary>
        <div className="catalog-header"><strong>{lock==='profile'?'Both samples':'Sample '+labels[active]} · {sample.profile.name}</strong>
          <span>Tap any weather to listen.</span></div>
        <div className="catalog-list">{[1,0].map(day=>
          <section key={day} aria-label={day?'Day presets':'Night presets'}>
            <h3><Glyph name={day?'sun':'moon-stars'}/>{day?'Day':'Night'}</h3>
            {profiles.filter(p=>p.day===day).map(p=>
              <button type="button" key={p.id} aria-pressed={sample.profile===p} onClick={()=>audition(p)}>
                <Glyph name={sample.profile===p&&audio.playing?'audio-waveform':p.icon}/>{p.name}
              </button>)}
          </section>)}</div>
      </details>}
    </Frame>
    <div className="room-bottom">
      <Frame type="room-stems" name={<><Glyph name="sliders" size={20} />Isolate layers</>}>
        <div className="room-layers" role="group" aria-label="Solo a layer">
          <button className="raised" disabled={!!trial} aria-pressed={solo < 0 && !muted.length}
            onClick={() => { setSolo(-1); setMuted([]); }}>Full mix</button>
          {layers.map((name, i) => <button key={name} className="raised" disabled={!!trial}
            aria-label={'Solo ' + name} aria-pressed={solo === i} onClick={() => {
              setSolo(solo === i ? -1 : i);
              if (muted.includes(i)) setMuted(old => old.filter(j => j !== i));
            }}>{name}</button>)}
        </div>
        <div className="room-mutes">{[5,6].map(i =>
          <button key={i} className="raised" disabled={!!trial} aria-pressed={muted.includes(i)}
            onClick={() => toggleMute(i)}><Glyph name="volume-x" />Mute {layers[i]}</button>
        )}</div>
        <p className="room-caption">Both samples use the same mix and target loudness.</p>
      </Frame>
      {blind ? <Frame name="Blind comparison" type="room-blind-help">
        <p>X is a random copy of A or B. Replay each sample, then guess to reveal the answer.</p>
        <p>Notes and mix controls return when you end the test.</p>
      </Frame> : <Notes key={sample.identity} sample={sample} label={active === 2 ? labels[trial.answer] : labels[active]} />}
    </div>
  </main>;
}
