import { memo } from 'react';
import { Glyph } from './Controls.jsx';
import Examples from './Examples.jsx';
import { layers } from './tuner.js';
import { arcPosition, sections } from './explain.js';
import './about.css';

// Decorative skyline, independent of the station.
// The small skyline uses a fixed pixel grid, including its rain and lights.
const towers = [
  [0, 30, 19], [20, 39, 12], [34, 24, 24], [59, 18, 10], [71, 35, 16],
  [89, 41, 15], [105, 31, 24], [131, 23, 18], [151, 30, 12], [164, 19, 25],
  [191, 34, 14], [207, 26, 19], [227, 37, 11], [240, 25, 18],
];
function Skyline() {
  return <svg aria-hidden="true" viewBox="0 0 256 76" preserveAspectRatio="xMidYMid slice" className="about-sky" shapeRendering="crispEdges">
  <defs>
    <linearGradient id="pangea-dusk" x2="0" y2="1">
      <stop stopColor="#181544"/><stop offset=".47" stopColor="#5949ba"/>
      <stop offset=".86" stopColor="#fd779f"/><stop offset="1" stopColor="#ffe69c"/>
    </linearGradient>
    <pattern id="pangea-rain" width="49" height="23" patternUnits="userSpaceOnUse">
      <path fill="#96ddff" d="M2 6h1v4H2zM19 13h1v5h-1zM31 3h1v3h-1zM39 16h1v2h-1zM11 0h1v2h-1z"/>
    </pattern>
  </defs>
  <path fill="url(#pangea-dusk)" d="M0 0h256v76H0z"/>
  <path fill="#9f86d9" opacity=".5" d="M18 23h14v-3h9v-4h21v4h8v5H18zM155 14h11V9h23v3h8v2h14v3h-56zM190 35h11v-4h12v-5h20v5h9v5h-52z"/>
  <path fill="#ffe989" d="M95 12h11v2h4v4h2v11h-2v4h-4v2H95v-2h-4v-4h-2V18h2v-4h4z"/>
  <path fill="#7862ca" d="M78 29h17v-3h9v-2h13v4h9v3H78z"/>
  <g fill="#302164">{towers.map(([x, y, width])=>
    <rect key={x} x={x} y={y+17} width={width+2} height={76} />)}</g>
  <path fill="#fe764a" d="M133 7h2v8h1v10h1v8h1v6h2v5h-2v5h2v5h2v4h2v4h3v4h-5l-6-11h-4l-6 11h-5v-4h3v-4h2v-4h2v-5h2v-5h-2v-5h2v-6h1v-8h1V15h1Z"/>
  <path fill="#fff8e2" d="M133 11h2v3h-2zM132 18h4v4h-4zM131 26h6v4h-6zM130 34h8v3h-8zM127 39h14v3h-14zM130 45h8v2h-8zM127 54h14v2h-14z"/>
  <path fill="#251646" d="M129 42h10v2h-10zM133 33h2v6h-2zM133 49h2v4h-2z"/>
  {towers.map(([x,y,width], i) => <g key={x} transform={'translate('+x+' '+(y + (i%2 ? 12 : 27))+')'}>
    <rect width={width} height="50" fill={i%3 ? '#191442' : '#100e30'}/>
    <path fill="#191442" d="M3 0v-2h5v2zM6 -2v-5h1v5z"/>
    {Array.from({length: Math.floor(width/4) * 7}, (_, n) => {
      const lit = (i*13 + n*7 + n*n) % 17;
      return <rect key={n} x={2+4*(n%Math.floor(width/4))} y={3+4*Math.floor(n/Math.floor(width/4))}
        width="2" height="2" fill={lit<3?'#fff390':lit<5?'#87e7f9':lit<7?'#e985cb':'#372467'}/>;
    })}
  </g>)}
  <path fill="url(#pangea-rain)" opacity=".69" d="M0 0h256v76H0z"/>
</svg>;
}

const glyph = {
  temp: 'baseline-thermostat', wind: 'wind', light: 'cloud-sun', cloud: 'cloud', humidity: 'drop-half',
  rain: 'drop', snow: 'snowflake', condition: 'radio-signal',
};

const Signals = memo(function Signals({ station, selected, onSelect, w }) {
  return <section id="signals" className="about-signals" aria-labelledby="readings-heading">
    <h2 id="readings-heading"><Glyph name="cloud-sun" size={24}/>Weather and sound</h2>
    <div className="about-signals-list">
      {station.signals.map(({id, label, value, effect, detail, insight, layers: targets})=>{
        const open = selected === id;
        const icon = id === 'light' && w?.day === 0 ? 'moon-stars' : glyph[id];
        return <div key={id} className="about-row">
          <button type="button" id={'signal-'+id} aria-controls={'detail-'+id} aria-expanded={open} onClick={()=>onSelect(open ? null : id)}>
            <span className="about-name"><Glyph name={icon} size={19}/>{label}</span>
            <span className="about-value">{value}</span>
            <span className="about-wire" aria-hidden="true"/>
            <span className="about-effect">{effect}</span>
            <Glyph name={open ? 'minus' : 'plus'} size={18}/>
          </button>
          <div id={'detail-'+id} role="region" aria-labelledby={'signal-'+id} className="about-detail" hidden={!open}>
            {insight&&<p className="insight">{insight}</p>}
            {detail&&<p>{detail}</p>}
            <p className="about-targets"><b>Layers</b> {targets.map(index=>layers[index]).join(' · ')}</p>
          </div>
        </div>;
      })}
    </div>
  </section>;
});

const pad = n => String(n).padStart(2, '0');
function Cycle({ radio, weather }) {
  const position = arcPosition(radio, weather.arrangement?.id || 'standby');
  return <section className="about-arc" aria-labelledby="form-heading">
    <h2 id="form-heading"><Glyph name="audio-waveform" size={24}/>The 24-bar cycle</h2>
    <div className="about-track">
      {position && <div className="about-count"><strong>{sections[position.section][0]}</strong>
        <span>Bar {pad(position.index+1)} / 24</span>
      </div>}
      <div className="about-segments" aria-hidden="true">
        {sections.map((section,i)=><span key={i}>
          {[0,1,2,3].map(j=>{
            const index=i*4+j;
            return <i key={j} className={position?.index === index ? 'now' : index < position?.index ? 'past' : ''}/>;
          })}
        </span>)}
      </div>
      <div className="about-pass"><span>{position ? 'Cycle '+pad(position.pass) : '6 sections'}</span>
        <span>{position && position.index % 6 >= 4 ? 'Weather solo' : '4 bars per section'}</span>
      </div>
    </div>
    <dl className="about-parts">
      {sections.map(([name, summary],i)=>
        <div key={name} aria-current={position?.section === i ? 'step' : undefined}>
          <dt>{name}</dt><dd>{summary}</dd>
        </div>)}
    </dl>
    <p className="about-tip">The city melody drops out for the last two bars of every six. The Answer, Clearing and Variation sections can change order.</p>
  </section>;
}

const Notes = memo(function Notes({ station, weather }) {
  return <section className="about-notes" aria-labelledby="more-heading">
    <h2 id="more-heading"><Glyph name="circle-info" size={24}/>How Pangea works</h2>
    <div className="about-questions">
      <details><summary>Where does the music come from?</summary>
        <p>Your browser makes the music as you listen, including the wind and rain.</p>
        <p>{weather.city && station.authored ? <><b>{weather.city}</b> is one of 26 cities with its own written melody.</> :
          <>There are 26 cities with their own written melodies.</>} For other cities, Pangea uses the name and location to pick a melody and an instrument.</p>
      </details>
      <details><summary>Why does the same city sound different when I come back?</summary>
        <p>The weather can change the tempo and which instruments you hear. Even if the weather stays the same, the melody varies a bit as it repeats.</p>
      </details>
      <details><summary>Why do the clips sound different from the radio?</summary>
        <p>Each clip plays two bars of one instrument. The clips use your main volume and mute settings but skip the mixer.</p>
      </details>
      <details><summary>What do the layers in the mixer control?</summary>
        <p>City controls the yellow notes on the score and Weather controls the notes outlined in cyan. Pulse is the beat, Air is the wind and background noise, and Drops adds rain and chimes.</p>
      </details>
      <details><summary>How often does the weather update?</summary>
        <p>Pangea checks <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> every 15 minutes. If an update fails, it uses the last reading for up to 24 hours, then switches to a standby melody.</p>
        <p>The Rain and Night filters only use current readings. Presets use simulated weather.</p>
      </details>
      <details><summary>What data does Pangea use?</summary>
        <p>If you don’t pick a home city, <a href="https://www.geojs.io/privacy/" target="_blank" rel="noreferrer">GeoJS</a> estimates your city from your IP address. A VPN can change the estimate. Pangea doesn’t use GPS or your microphone.</p>
        <p>Open-Meteo gets your city searches and the coordinates of cities on the radio. City names come from <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>. These services can see your IP address.</p>
        <p>Cloudflare hosts Pangea. Its <a href="https://developers.cloudflare.com/web-analytics/about/" target="_blank" rel="noreferrer">Web Analytics</a> counts page views and measures load times without using cookies.</p>
        <p>This tab keeps the estimate and weather readings. Your browser saves the home city you pick, your pins, style, mix and units. Pangea doesn’t save your IP address in your browser.</p>
      </details>
    </div>
  </section>;
});

export default function About({ station, radio, weather, w, place, selected, onSelect, score, imperial, expired, bank }) {
  return <article className="guide" aria-labelledby="example-heading">
    <Examples skyline={<Skyline/>} {...{station, radio, weather, score, place, w, imperial, expired, bank}}/>
    <div className="about-body">
      <Signals {...{station, selected, onSelect, w}}/>
      <Cycle {...{radio, weather}}/>
      <Notes {...{station, weather}}/>
    </div>
  </article>;
}
