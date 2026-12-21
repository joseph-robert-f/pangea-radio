// Self-contained ES module shared by the worklet and the compatibility player.
export function classifyWeather(w) {
  const code = w.code, rate = 3600 * (w.rain || 0) / (w.interval || 900);
  if (code >= 95) return 'storm';
  if (w.snow > 0 || (code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 80 && code <= 82) || (w.showers > 0 && w.showers >= .5*w.rain)) return 'showers';
  if (rate >= 7.5 || code === 65 || code === 67) return 'downpour';
  const rainCode = code >= 61 && code <= 67;
  if ((code >= 51 && code <= 57) || (rate > 0 && rate <= .5 && !rainCode)) return 'drizzle';
  if (rate > 0 || rainCode) return 'rain';
  if (code === 45 || code === 48) return 'fog';
  if (w.wind >= 30) return 'wind';
  if (w.wind >= 16) return 'breeze';
  if (w.cloud >= 75) return 'overcast';
  if (w.cloud >= 28) return 'clouds';
  if (w.temp >= 30) return 'hot';
  if (w.temp <= 5) return 'cold';
  return 'clear';
}

const titles = {
  clear:['Still night','Sunlit skies'], hot:['Warm night','Hot sun'], cold:['Winter night','Winter sun'],
  clouds:['Cloudy night','Broken clouds'], overcast:['Overcast night','Overcast'], fog:['Night fog','Fog'],
  breeze:['Night breeze','Breeze'], wind:['Night wind','High winds'], drizzle:['Night drizzle','Drizzle'],
  rain:['Night rain','Steady rain'], showers:['Night showers','Showers'], downpour:['Night downpour','Downpour'],
  snow:['Night snow','Snowfall'], storm:['Night thunder','Thunderstorm'],
};

// Offsets from the written D collection, [day, night]. All pitched layers
// move together, so an interval in a city's call survives a key change.
const offsets = {
  clear:[0,-2], hot:[2,-3], cold:[3,5], clouds:[-2,2], overcast:[-3,-1],
  fog:[-4,-4], breeze:[1,4], wind:[4,-1], drizzle:[3,1], rain:[-2,-5],
  showers:[1,3], downpour:[-1,-4], snow:[5,2], storm:[-5,0],
};
const chromatic=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
function transposeName(name, shift) {
  return name.replace(/[A-G]♯?/g, root=>chromatic[(chromatic.indexOf(root)+shift+12)%12]);
}

const unit = x => Math.min(1, Math.max(0, x));
export function weatherScore(w) {
  const family = classifyWeather(w);
  const style = w.style === 'lofi' || w.style === 'minimal' ? w.style : 'ambient';
  const day = w.day ? 1 : 0, cloud = unit((w.cloud ?? 50) / 100), sun = day * (1 - cloud);
  const transpose = offsets[family][1-day], key = transposeName('D',transpose);
  const temp = w.temp ?? 16, cold = unit((17-temp)/22), heat = unit((temp-13)/22);
  const wind = unit(((w.wind || 0)-1)/36), damp = unit((w.humidity ?? 60)/100);
  const hour = Number.isFinite(w.hour) ? w.hour : (day ? 12 : 0);
  const light = .5 - .5*Math.cos(hour * Math.PI / 12);
  const storm = family==='storm';
  const snow = unit(Math.sqrt((w.snow||0)*3600/(w.interval || 900)*.54) + (family==='snow' ? .23 : 0));
  const wetFloor = ({drizzle:.12, rain:.27, showers:.38, downpour:.82, storm:.34})[family] || 0;
  const rain = Math.max(wetFloor,unit(Math.sqrt((w.rain||0)*3600/(w.interval || 900)/8)));
  const bright = unit(.12+.26*day+.42*sun+.1*light+.08*heat-.13*rain-.06*cloud-.08*cold);
  const drive = unit(.08+.34*wind+.38*sun+.15*day+.15*rain-.12*snow+.16*Number(storm));
  const room = unit(.24*damp+.76*(w.arrangement?.room ?? (day ? .47 : .72)));
  const pace = w.arrangement?.pace ?? 1;
  const tempo = style==='minimal' ? 97+11*sun+13*wind+4*day+5*rain-4*snow :
    style==='lofi' ? 66+12*sun+11*wind+3*day+4*rain-4*snow :
    55+20*sun+20*wind+6*day+6*rain-5*snow;
  const bpm = Math.max(45,Math.min(140,Math.round((tempo+light*3)*pace)));
  const title = family==='rain' && temp<11 && day ? 'Cold rain' : titles[family][day];
  const cue = w.arrangement?.cue;
  return {style, family, key, transpose, day, light, cloud, cold, heat, sun, wind, damp, snow, rain, room, bright, drive, bpm, title, cue};
}

// These are original musical postcards. The rhythm is written in sixteenths
// over two bars, the pitches in MIDI. Each call has its own opening interval,
// breath marks and characteristic attack. Its identity survives a change of sky.
const calls = {
  tokyo:          [35.68,139.65,'glass','turn', [0,2,3,5,9,12,17,23], [78,81,78,76,71,74,69,71]],
  london:         [51.51,-.13,'keys','walk', [0,3,7,10,12,18,23], [59,66,64,62,57,61,62]],
  'new york':     [40.71,-74,'jazz','walk', [0,3,4,7,11,15,18,22], [69,73,74,78,76,69,71,66]],
  reykjavik:      [64.15,-21.94,'bow','long', [0,6,11,16,25], [64,78,71,81,76]],
  'cape town':    [-33.92,18.42,'mallet','weave', [0,3,6,8,11,14,20], [62,69,71,66,64,69,62]],
  singapore:      [1.29,103.85,'bells','weave', [0,1,5,8,10,15,19,22], [71,76,78,74,81,78,69,74]],
  'rio de janeiro':[-22.91,-43.17,'guitar','strum', [0,3,6,7,10,14,17,23], [66,69,64,62,59,64,66,62]],
  paris:          [48.86,2.35,'reed','turn', [0,4,6,9,13,17,21], [69,71,73,76,71,69,66]],
  sydney:         [-33.87,151.21,'harp','strum', [0,2,6,8,12,15,22], [62,66,71,76,78,74,69]],
  honolulu:       [21.31,-157.86,'slide','long', [0,5,8,11,16,24], [69,76,74,71,66,69]],
  anchorage:      [61.22,-149.90,'flute','long', [0,4,10,13,16,23], [71,62,64,69,78,76]],
  vancouver:      [49.28,-123.12,'felt','turn', [0,2,5,10,14,17,24], [66,64,62,69,71,66,64]],
  'los angeles':  [34.05,-118.24,'tines','walk', [0,2,7,9,14,16,21], [64,71,69,66,74,71,69]],
  'mexico city':  [19.43,-99.13,'paired','turn', [0,3,5,6,12,16,19,24], [71,69,66,69,74,71,64,66]],
  bogota:         [4.71,-74.07,'clarinet','long', [0,5,6,10,15,16,22], [57,64,66,62,59,57,64]],
  manaus:         [-3.12,-60.02,'ocarina','weave', [0,1,4,8,9,15,19], [66,71,69,62,64,66,71]],
  'buenos aires': [-34.60,-58.38,'bellows','walk', [0,4,5,8,11,16,18,23], [59,62,66,69,67,66,64,59]],
  dakar:          [14.72,-17.47,'bridge','weave', [0,3,5,8,10,13,17,19,24], [69,62,74,71,64,76,74,66,69]],
  cairo:          [30.04,31.24,'lute','turn', [0,2,3,6,10,12,13,17,22], [57,61,62,57,64,66,64,62,57]],
  nairobi:        [-1.29,36.82,'thumb','weave', [0,2,6,9,11,15,18,21], [71,66,74,69,71,76,69,66]],
  istanbul:       [41.01,28.98,'zither','turn', [0,3,4,5,9,12,16,19,22], [64,67,66,64,71,69,67,66,64]],
  mumbai:         [19.08,72.88,'bent','turn', [0,2,6,7,9,14,18,25], [62,64,69,71,69,66,64,62]],
  bangkok:        [13.76,100.50,'vibes','weave', [0,2,4,7,10,12,17,23], [76,71,74,69,66,71,69,62]],
  yakutsk:        [62.03,129.73,'organ','long', [0,7,12,15,21], [59,69,66,62,64]],
  beijing:        [39.90,116.41,'silk','turn', [0,1,4,6,10,15,18,20], [66,69,71,74,71,64,69,66]],
  auckland:       [-36.85,174.76,'strings','long', [0,6,8,13,17,22], [62,71,76,69,66,64]],
};
const instruments = {
  glass:'Glass plucks', keys:'Muted electric piano', jazz:'Jazz piano', bow:'Bowed harmonics',
  mallet:'Wooden mallets', bells:'Singing bells', guitar:'Nylon guitar', reed:'Soft reeds',
  harp:'Harp', slide:'Slide guitar', flute:'Breath flute', felt:'Felt piano', tines:'Electric tines',
  vibes:'Vibraphone', lute:'Double strings', organ:'Reed organ', silk:'Silk strings', strings:'Bowed strings',
  paired:'Twin guitars', clarinet:'Low clarinet', ocarina:'Ocarina', bellows:'Bandoneon',
  bridge:'Bridge harp', thumb:'Thumb piano', zither:'Zither', bent:'Bending strings',
};
export function instrumentName(voice) {
  return Object.hasOwn(instruments,voice) ? instruments[voice] : '';
}
const scale = [45,47,50,52,54,57,59,62,64,66,69,71,74,76,78,81,83];
const contours = [
  [0,2,1,4,2,0], [0,3,2,0,-1,1], [0,1,3,2,4,2], [0,-2,-1,2,1,0],
  [0,-1,2,1,-2,0], [0,3,1,2,0,-1], [0,1,-1,2,3,1], [0,-2,1,0,2,3],
  [0,2,4,3,1,2], [0,1,0,-2,-1,1], [0,-1,-2,0,3,2], [0,3,2,-1,0,2],
];
const rhythms = [
  [0,2,5,9,12,17], [0,3,5,8,11,16], [0,2,6,10,14,18],
  [0,3,6,8,12,19], [0,4,6,9,11,16], [0,2,4,7,12,18],
];
export function cityPhrase({city='',lat,lon}) {
  const name = city.trim().normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  let call = Object.hasOwn(calls,name) ? calls[name] : null;
  if (call && (Math.abs(call[0]-lat)>1 || Math.abs(call[1]-lon)>1)) call=null;
  const key = call ? name : [name, Math.round(lat||0), Math.round(lon||0)].join('|');
  let id = 2166136261;
  for (let i=0; i<key.length; i++) id = Math.imul(id ^ key.charCodeAt(i), 16777619);
  if (call) {
    const [,,voice,groove,ticks,notes]=call;
    return {id,authored:true,instrument:instruments[voice],voice,groove,ticks:ticks.slice(),degrees:notes.map(n=>n-50),notes:notes.slice()};
  }
  const origin = 6 + ((id>>>8) % 5);
  const contour = contours[(id>>>16) % contours.length];
  const degrees = contour.map((offset,i) => origin + offset + (i===4 ? ((id>>>24)%3)-1 : 0));
  const voices = Object.keys(instruments), voice = voices[(id>>>11)%voices.length];
  const groove = ['walk','turn','weave','long','strum'][(id>>>21)%5];
  return {id,authored:false,instrument:instruments[voice],voice,groove,ticks:rhythms[(id>>>4)%rhythms.length].slice(),
    notes:degrees.map(i=>scale[i]),degrees};
}

// Low root, then four playable chord tones. Each pair of bars has a melody
// and a response. The voicings move independently of the city's call.
const chords = [
  [38,45,54,61,64], [33,45,52,59,64], [35,42,50,57,66], [31,43,54,59,62],
  [40,47,55,62,66], [30,42,52,57,61], [31,47,54,57,62], [33,40,50,54,61],
  [35,50,57,61,64], [33,50,55,59,64], [38,50,57,64,69], [35,47,54,59,66],
  [40,52,59,66,71], [33,45,52,57,64],
  [31,47,52,57,62], [35,50,54,57,61], [38,45,54,59,64], [40,47,55,62,69],
  [33,49,55,59,66], [30,45,49,52,59], [35,43,54,59,62], [33,52,57,59,61],
  [31,47,52,55,62], [30,45,50,57,62],
];
export function chordRoot(index) { return chords[index]?.[0]; }
const names = ['Dmaj9','Asus2','Bm7','Gmaj7','Em9','F♯m7','Gmaj9','Dmaj9/A',
  'Bm11','A9sus4','Dsus2','B5','Esus2','A5','G6/9','Bm9','D6/9','Em11','A13','F♯m11','Gmaj7/B','Aadd9','Em7/G','D/F♯'];

// Voice designs share an additive oscillator but have their own resonances,
// attack transient, bow or breath noise, pitch curves and characteristic decay.
//                   wave      attack release partials       color glide   vib   trem  breath  gain
const patches = {
  glass:   ['sine',    .006, 1.26,  2.71,4.09, .45, .004, 0,     0,    0,   .93],
  keys:    ['sine',    .012, 2.1,   2.00,3.01, .27, .002, .0007, .059, 0,  1.04],
  jazz:    ['felt',    .007, 1.81,  2.00,3.01, .32, .003, 0,     0,    .03, 1.07],
  bow:     ['bow',     .135, 2.65,  2.01,4.00, .19,-.017, .0026, .09,  .08, .95],
  mallet:  ['wood',    .005, .68,   3.96,6.31, .43, .01,  0,     0,    .03, 1.2],
  bells:   ['sine',    .008, 2.65,  3.12,5.41, .39, .002, 0,     .07,  0,   .86],
  guitar:  ['nylon',   .006, 1.44,  2.01,3.01, .33, .008, .0006, 0,    .04, 1.13],
  reed:    ['reed',    .046, 1.14,  3.01,5.01, .17,-.011, .0023, .045, .1,  1.09],
  harp:    ['nylon',   .005, 1.95,  2.00,4.01, .26, .004, 0,     0,    0,   1.12],
  slide:   ['round',   .043, 1.84,  2.01,3.02, .23,-.092, .0027, .062, 0,   .99],
  flute:   ['round',   .061, 1.37,  2.00,4.02, .11,-.015, .0024, .05,  .14, .96],
  felt:    ['felt',    .016, 2.53,  2.00,3.00, .14, .001, 0,     0,    .02, 1.05],
  tines:   ['sine',    .007, 2.03,  3.01,5.01, .35, .002, .0016, .084, 0,  1.02],
  vibes:   ['sine',    .006, 2.39,  4.02,6.17, .27, .004, .0005, .21,  0,   .98],
  lute:    ['strings', .004, 1.05,  2.01,5.02, .34, .019, .0005, 0,    .062,1.08],
  organ:   ['organ',   .095, 1.57,  2.01,4.00, .16,-.005, .0014, .12,  0,   .98],
  silk:    ['strings', .006, 1.57,  2.00,4.01, .36,-.019, .0014, .062, .016,1.04],
  // City colours. A little unison spread for paired strings and reeds,
  // stopped odd partials for low winds and a short metallic tine for Nairobi.
  paired:  ['nylon',  .005, 1.13,  3.01,4.99, .44, .012, .0003, 0,    .052,1.01],
  clarinet:['hollow', .057, 1.27,  3.00,5.00, .32,-.011, .0014, .038, .075,1.20],
  ocarina: ['sine',   .079,  .84,  2.01,3.00, .12,-.045, .0031, .082, .18, 1.06],
  bellows: ['organ',  .044, 1.06,  2.00,3.02, .26,-.007, .0011, .139, .05, .92],
  bridge:  ['strings',.004, 1.12,  2.00,3.97, .37, .022, .0005, .033, .06, 1.19],
  thumb:   ['wood',   .004, 1.39,  5.89,4.04, .38,-.008, .0006, .05,  .04, 1.13],
  zither:  ['silk',   .004, 1.72,  2.02,4.04, .42, .008, .0006, .039, .026,1.03],
  bent:    ['strings',.026, 2.08,  2.98,5.01, .32,-.126, .0033, .061, .044,1.13],
  strings: ['bow',     .111, 1.93,  2.00,3.01, .15,-.013, .0021, .088, .05, 1.06],
};

// The arranger can play immediately while the selected weather bank loads.
// All 28 long-form scores arrive as plain data, never as code on the audio thread.
function scoreFor(w, goal) {
  const a = w.arrangement;
  if (a?.chords?.length && a.answer?.length && patches[a.voice]) return a;
  const wet=goal.rain>.05, dark=!goal.day || wet;
  return {
    id:'standby', chords:dark ? [15,7,6,4,2,3,5,9] : [16,6,2,21,0,14,8,9],
    voice:wet ? 'guitar' : dark ? 'keys' : 'harp', feel:wet ? .045 : .012,
    answer:dark ? [[1,66,.68,.64],[6,62,.69,.86],[12,59,.74,1.1],[20,57,.7,1.3]]
      : [[1,62,.61,.48],[3,66,.7,.56],[6,69,.63,.72],[12,76,.88,1.1],[20,71,.74,1.3]],
    comp:[0,7,12,16,23], bass:[[6,7,.52],[11,12,.63],[22,7,.47],[28,12,.4]],
  };
}

export function explainArrangement(w) {
  const {id,voice}=scoreFor(w,weatherScore(w));
  return {id,voice};
}

function stream(seed) {
  let state = seed || 1971;
  return () => {
    state ^= state<<13;
    state ^= state>>>17;
    state ^= state<<5;
    return (state>>>0)/4294967296;
  };
}
const fields = ['day','light','wind','cold','heat','room','damp','bright','drive','rain','snow','bpm','sun','cloud'];

// 3.2C. Write a pair of bars before either player enters. Time is in
// sixteenths. Only onsets are handed over. Tails can ring across a handoff.
function nearestTone(note, chord, previous) {
  let best=note, cost=Infinity;
  for (const tone of chord) {
    const p=tone+12*Math.round((note-tone)/12);
    // Prefer a small step into the last chord. Keep a repeated pitch when
    // written that way, but don't flatten a moving line into a repeated note.
    const distance=Math.abs(p-note)+.33*Math.abs(p-previous)+
      (p===previous && note!==previous ? 2.2 : 0);
    if (distance<cost) { cost=distance; best=p; }
  }
  return best;
}

// 3.2D. Short continuations for the second statement, written against
// the last two beats of bar one and the downbeat of bar two. A line
// recalls a distinctive interval or a syncopation from that city.
const turns = {
  glass:    [[10,76],[12,71],[15,74],[18,69]],
  keys:     [[11,62],[14,57],[16,61],[19,62]],
  jazz:     [[9,78],[12,76],[15,73],[18,69]],
  bow:      [[12,71],[18,76]],
  mallet:   [[10,66],[13,64],[16,69],[19,62]],
  bells:    [[10,74],[12,81],[15,78],[19,74]],
  guitar:   [[9,62],[12,59],[15,64],[18,66]],
  reed:     [[11,76],[14,73],[16,71],[19,69]],
  harp:     [[10,76],[13,78],[16,74],[18,69]],
  slide:    [[12,74],[18,69]],
  flute:    [[12,64],[16,69],[19,76]],
  felt:     [[10,69],[14,71],[17,64]],
  tines:    [[11,66],[14,74],[16,71],[18,69]],
  paired:   [[10,69],[13,74],[16,71],[19,66]],
  clarinet: [[11,62],[15,59],[18,57]],
  ocarina:  [[10,62],[11,64],[16,71]],
  bellows:  [[10,69],[13,67],[16,66],[18,59]],
  bridge:   [[10,71],[12,64],[15,76],[19,69]],
  lute:     [[9,57],[12,64],[14,66],[17,62]],
  thumb:    [[10,69],[13,71],[16,76],[19,66]],
  zither:   [[9,64],[12,71],[15,69],[18,64]],
  bent:     [[10,71],[12,69],[15,66],[19,62]],
  vibes:    [[9,69],[12,66],[14,71],[18,62]],
  organ:    [[12,66],[18,64]],
  silk:     [[9,74],[12,71],[16,64],[18,69]],
  strings:  [[12,76],[15,69],[19,64]],
};

// A quiet counterline borrows the local weather score, preserving its
// contour and rhythm. Work around the lead player's attacks, including
// the extra octave and turn ornaments, and protect the opening gesture.
function counterline(city,score,lead,line,part,breathe,at,returning) {
  const fills=[];
  if (lead.length<3 || (part===2 && city.groove!=='walk')) return fills;
  const held=patches[score.voice][1]>.035;
  const slack=held ? 2 : 1;
  const cap=part===2 || breathe || held ? 1 : city.groove==='walk' || part===4 ? 3 : 2;
  const occupied=lead.map(e=>e.t);
  for(let j=0;j<lead.length-1;j++){
    const a=lead[j],gap=lead[j+1].t-a.t;
    if (city.groove==='weave' && a.i%2===0 && gap>=4) occupied.push(a.t+2);
    if (city.groove==='turn' && a.i===2 && gap>=3) occupied.push(a.t+1);
  }
  // Use the bank's pitches in a complementary register. If the held
  // note rubs by a semitone, try its closest consonant chord tone.
  for(let j=2;j<lead.length && fills.length<cap;j++) {
    const prev=lead[j-1], next=lead[j];
    const min=Math.max(8,prev.t+2), max=next.t-2;
    if (max<min) continue;
    for(const [t,written,strength,length] of line) {
      if(fills.length>=cap) break;
      if(t<min-slack || t>max+slack) continue;
      const pos=Math.min(max,Math.max(min,t));
      if(occupied.some(x=>Math.abs(x-pos)<2) ||
         (fills.length && pos-fills.at(-1).t<(held ? 5 : 3))) continue;
      const anchor=prev.pitch>=70 ? prev.pitch-7 : prev.pitch+5;
      let pitch=written+12*Math.round((anchor-written)/12);
      if(pitch>78)pitch-=12;
      if(pitch<53)pitch+=12;
      // On later passes don't pre-empt the next city note with a
      // near-unison from the other side of the stereo field.
      const clear=p=>![0,1,11].includes(Math.abs(p-prev.pitch)%12) &&
        (!returning || ![0,1,11].includes(Math.abs(p-next.pitch)%12));
      if(!clear(pitch)){
        const tones=at(pos).filter(clear);
        if(!tones.length)continue;
        pitch=nearestTone(pitch,tones,prev.pitch);
      }
      fills.push({t:pos,pitch,strength,length:Math.min(length,(next.t-pos)*.23)});
    }
  }
  return fills;
}

export function planDuet(city,score,bar,part,breathe,lift,snow=false) {
  const lead=[], reply=[], ticks=city.ticks, notes=city.notes;
  const last=notes.length-1, cycle=bar%6, reprise=cycle===0;
  const line=bar%4>=2 && score.response ? score.response : score.answer;
  const at=t=>chords[score.chords[(bar+(t>>4))%score.chords.length]];
  const open=bar%24===0, quiet=part===2;
  const sustained=city.groove==='long';
  if (cycle!==4) {
    // State the whole written call, then develop the head or the tail.
    // The third phrase still belongs entirely to the weather soloist.
    if (open || (reprise && !quiet && part!==1)) {
      for (let i=0; i<=last; i++) {
        if (!open && i>2 && i<last &&
            ((breathe && i===last-1) || (part===3 && i===last-2) || (snow && i%2))) continue;
        let pitch=notes[i];
        if (!open && i===last) pitch=nearestTone(pitch,at(ticks[i]),lead.at(-1).pitch);
        lead.push({t:ticks[i],pitch,i});
      }
    } else {
      // Leave an extra beat after some weather solos. Respond to the first
      // phrase with its opening rhythm or the answering turn at its end.
      const tail=part===3 || part===5 || (part===1 && lift<0);
      const pickup=quiet ? 4 : reprise ? 2 : part===4 ? 0 : 2;
      const source=tail ? last-3 : 0;
      const count=quiet || breathe || sustained || snow ? 2 : part===4 ? 4 : 3;
      for (let i=source; i<Math.min(last,source+count); i++) {
        const t=pickup+ticks[i]-ticks[source];
        if (t>11 && lead.length>=2) break;
        lead.push({t,pitch:notes[i],i});
      }
      const prev=lead.at(-1);
      // Let the city finish the thought in its own idiom. Keep the old
      // shorter cadence in quiet sections and on alternating returns.
      const develop=city.authored && !tail && !quiet &&
        (part===0 || part===4 || (!breathe && !snow));
      if(develop) {
        for(const [t,pitch] of turns[city.voice]){
          if(t-prev.t<(sustained ? 3 : 2))continue;
          lead.push({t,pitch,i:last,turn:true});
        }
        const final=lead.at(-1);
        final.pitch=nearestTone(final.pitch,at(final.t),lead.at(-2).pitch);
      } else {
        const t=Math.max(quiet ? 12 : 10,Math.ceil((prev.t+(sustained ? 5 : 3))/2)*2);
        const target=tail ? notes[last] : notes[Math.min(last,prev.i+1)];
        const pitch=nearestTone(target,at(t),prev.pitch);
        lead.push({t,pitch,i:last});
      }
    }
  }
  // Keep the full call at the top of every cycle. On later exchanges
  // resolve a fragment toward another note from this city's own phrase.
  // Leave the quiet section, breath marks and every weather solo alone.
  if (bar>=24 && city.authored && !open && !quiet && !breathe && !snow && lead.length>=3) {
    const pass=Math.floor(bar/24);
    const ending=(pass+Math.floor(bar%24/6))%4;
    const final=lead.at(-1), prev=lead.at(-2);
    if (ending) {
      const target=notes[ending===1 ? 0 : ending===2 ? 1 : last-1];
      const near=target+12*Math.round((final.pitch-target)/12);
      // Move the cadence by an eighth only within its original chord.
      // Keep enough space before the next written weather entrance.
      const move=ending===2 ? -2 : ending===3 ? 2 : 0;
      const t=final.t+move;
      const gap=sustained ? 5 : 3;
      const [pickup=32, next]=line.find(([tick])=>tick>=final.t+gap) || [];
      if ((t>>4)===(final.t>>4) && t-prev.t>=gap && pickup-t>=gap) final.t=t;
      const pitch=nearestTone(near,at(final.t),prev.pitch);
      // A chord tone can still be a semitone from the next entrance.
      const rub=next!=null && pickup-final.t<=6 && [1,11].includes(Math.abs(pitch-next)%12);
      if (!rub && pitch!==prev.pitch && Math.abs(pitch-prev.pitch)<=7) final.pitch=pitch;
    }
  }
  // The second bar's own written material answers the soloist. Take a
  // contiguous ending, not isolated notes scattered between city attacks.
  // A late call with little space gets a single resolving note or a rest.
  const end=lead.at(-1);
  const earliest=end ? end.t+(sustained ? 5 : 3) : 0;
  const rest=quiet && cycle===2 && breathe;
  if (!rest) {
    for (let i=0;i<line.length;i++) {
      const [t,pitch,strength,length]=line[i];
      if (t<earliest || t>29) continue;
      // In a busy exchange, leave out a weak pickup immediately
      // before the beat. Keep the full written weather solos.
      if (bar>=24 && !open && lead.length && line.length>=8 && t%4===3 &&
          line[i+1]?.[0]===t+1 && strength<line[i+1][2] && !quiet) continue;
      if (quiet && reply.length && t-reply.at(-1).t<4) continue;
      if (t>=28 && reply.length && t-reply.at(-1).t<2) continue;
      reply.push({t,pitch,strength,length,i});
    }
    // Never rush a flourish to fit. Place a single soft cadence in the
    // remaining space when the written reply ended before the handoff.
    if (!reply.length && earliest<=28 && !quiet) {
      const [,pitch,strength,length]=line.at(-1);
      reply.push({t:28,pitch,strength,length,i:line.length-1});
    }
  }
  if (reply.length) {
    const final=reply.at(-1), prev=reply.at(-2)?.pitch ?? end?.pitch ?? final.pitch;
    final.pitch=nearestTone(final.pitch,at(final.t),prev);
    final.length=Math.max(final.length,.85);
  }
  const fills=rest ? [] : counterline(city,score,lead,line,part,breathe,at,bar>=24 && !open && !quiet);
  // On later returns let the city's signature interval slip back into
  // an open stretch of the reply. Keep the clearing and solo bars intact.
  const echo=[];
  if(lead.length && reply.length && !quiet && !breathe && part!==0 && !sustained) {
    const from=part===5 ? last-1 : 0;
    const space=Math.max(2,Math.min(4,ticks[from+1]-ticks[from]));
    for(let j=0;j<reply.length;j++){
      const left=reply[j].t, right=reply[j+1]?.t ?? 32;
      const start=left+2+(left%2);
      if(start<18 || start+space>right-2)continue;
      const a=notes[from], b=notes[from+1];
      if([0,1,11].includes(Math.abs(a-reply[j].pitch)%12))continue;
      echo.push({t:start,pitch:a,length:space*.2},
        {t:start+space,pitch:nearestTone(b,at(start+space),a),length:.48});
      break;
    }
  }
  return {lead,reply,fills,echo};
}

export function createMusic(sampleRate, weather, seed) {
  const sr = sampleRate, tau = 2*Math.PI, size = 4096, mask = size-1;
  // Audio-rate random samples, orchestration and rain never consume the same
  // stream. Changing the sample rate cannot reroll a city or its score.
  const rnd = stream(seed ^ 0x537ae27);
  const spray = stream(seed ^ 0x85ebca6b);
  const noiseSample = stream(seed ^ 0x34d18fb7);
  const variation = stream(seed ^ 0xc71ad571);
  const waves = {};
  const spectra = {
    hollow:[.81,.018,.19,0,.061,0,.027],
    sine:[1], silk:[.76,.165,.088,.034,0,.018], bass:[.85,.145,.084],
    reed:[.72,.19,-.22,0,.13,0,-.058], round:[.92,.111,.044],
    nylon:[.76,.175,-.121,-.082,.017,.036,.02], felt:[.83,.125,.061,.034],
    wood:[.89,.061,-.047], organ:[.75,.31,.14,.16,.09,.053,.028],
    strings:[.66,.28,.144,.11,.088,.041,.048,.021,.018], bow:[.65,.261,.13,.09,.036,.06,.021,.017],
  };
  for (const [label,shape] of Object.entries(spectra)) {
    const wave=waves[label]=new Float32Array(size);
    for (let j=0;j<size;j++) {
      const phase=tau*j/size;
      for (let k=0;k<shape.length;k++) wave[j]+=shape[k]*Math.sin(phase*(k+1));
    }
  }
  const {sine,silk,bass,reed}=waves;
  const targetMix = Array(7).fill(1), mix = targetMix.slice(), level = Array(7).fill(0);
  // Stereo peak meters before the shared room. The trims compensate for
  // the different dynamic ranges of each instrument.
  const trim = [5,8,8,16,6,15,17];
  let stems = new Float32Array(14*128);
  let goal = weatherScore(weather), m = {...goal};
  let city = cityPhrase(weather), style = goal.style;
  let score = scoreFor(weather,goal), shift=goal.transpose;
  let tape = Number(style==='lofi'), gate = Number(style==='minimal');
  let chord, chordIndex=-1, chordName='—', bar=-1, tick=15, countdown=0;
  let changePending=false, percussion=0;
  let part=0, lift=0, energy=1, colour=1, movement=1, rotate=0, breathe=false;
  const voices=[];
  // Never change the mixer settings for a temporary solo. The existing gain
  // smoothing is shared by fader adjustments and transitions into/out of solo.
  const savedMix=targetMix.slice();
  let solo=null, pendingSolo=null;
  let frames=0, epoch=0, arrangementId=score.id, tracking=true, events=[], beats=[];

  function note(layer,key,start,amplitude,attack,hold,decay,pan=0,cents=0,drum='',patch=null,primary=true) {
    if (amplitude<.0003 || voices.length>=104) return;
    if (layer!==4) key+=shift;
    if (layer===1 && key<29) key+=12;
    if (layer===1 && key>54 || layer===6 && key>98) key-=12;
    const hz=440*2**((key-69+cents/100)/12), s=size*hz/sr;
    const a=Math.min(1,Math.max(-1,pan));
    const lg=amplitude*Math.sqrt(.5-a*.48), rg=amplitude*Math.sqrt(.5+a*.48);
    const elect=style==='minimal', vinyl=style==='lofi';
    const table=patch ? waves[patch[0]] : layer===1 ? bass : layer===0 ? (elect ? reed : vinyl ? sine : silk) : sine;
    const partial=patch ? patch[3] : layer===6 ? 2.32 : 1.003;
    const hf=patch ? patch[4] : layer===6 ? 3.05 : 3;
    const bend=patch ? patch[6] : drum==='kick' ? 2.4 : layer===4 ? .24 : layer===6 ? .016 : 0;
    const b=patch ? patch[5]*(.61+.56*m.bright+.12*m.heat)*(vinyl ? .86 : 1)
      : layer===6 ? .28 : .017+.11*m.bright;
    const fm=patch===patches.keys || patch===patches.tines ? .29 :
      (vinyl && (layer===2 || layer===0)) ? .125 : 0;
    const random=layer===6 ? spray : rnd;
    const p=drum ? 0 : random()*size;
    const speed=patch===patches.bent ? .088 : patch===patches.slide ? .058 : patch?.[7] ? .041 : layer===4 ? .018 : .012;
    voices.push({
      primary,pitch:key,duration:attack+hold+.35*decay,
      layer,t:-Math.round(start*sr),hold:Math.ceil((attack+hold)*sr),
      life:Math.ceil((hold+attack+decay*1.49)*sr),inc:1/Math.max(1,attack*sr),
      p,q:p*.49,z:0,s,table,lg,rg,env:0,fall:Math.exp(-5/(sr*decay)),
      pb:partial,pc:hf,b,bb:Math.exp(-4.8/(sr*Math.max(.035,decay*.48+hold))),
      bend,slide:Math.exp(-1/(speed*sr)),modulation:fm*size,
      drum,noise:(random()*4294967296)|0,lo:0,mid:0,
      vibrato:patch?.[7]||0,trem:patch?.[8]||0,breath:patch?.[9]||0,
      lfo:p,lfoStep:(4.2+1.7*random())*size/sr,
    });
  }

  function play(layer,voice,key,delay,gain,span,pan,detune=0,primary=true) {
    const patch=patches[voice];
    const sustained=patch[1]>.035;
    const excite=style==='minimal' ? .62 : style==='lofi' ? .84 : 1;
    const cushion=layer===3 && voice==='harp' ? .008 : 0;
    const attack=Math.min(.4*span,(patch[1]+cushion)*(1+.47*m.cold)*excite);
    const hold=span*(sustained ? .68 : .088)*excite;
    const tail=patch[2]*(.6+.36*m.damp+.42*m.snow)*excite*Math.min(1.22,.58+.95*span);
    const amp=gain*patch[10]*(key>77 ? .89 : 1);
    const wide=pan*(.87+.45*m.wind);
    note(layer,key,delay,amp,attack,hold,tail,wide,detune,'',patch,primary);
    if (voice==='paired' || voice==='bellows' || voice==='zither') {
      const paired=voice==='paired', reed=voice==='bellows';
      note(layer,key+(paired && key<=71 ? 12 : 0),delay+(paired ? .018 : .009),
        amp*(reed ? .33 : .28),attack,hold,tail*.86,-wide,detune+(reed ? -7 : 6.4),'',patch,false);
    }
    if (voice==='bow' || voice==='lute' || voice==='jazz' || voice==='strings') {
      const harmonic=voice==='bow';
      note(layer,key+(harmonic ? 12 : 0),delay+.008,amp*(harmonic ? .21 : .29),
        attack*1.13,hold,tail*.87,-wide,detune+5.2,'',harmonic ? patches.flute : patches.felt,false);
    }
  }

  // Move to the new phrase on the next sixteenth. Retire scheduled notes
  // and release all sounding oscillators in place, leaving delay tails intact.
  function retune() {
    const fade = Math.exp(-5/(sr*.24));
    for (let i=voices.length-1; i>=0; i--) {
      const v=voices[i];
      if (v.t<0) voices.splice(i,1);
      else {
        // A delay ending exactly on this block boundary has t=0 but will
        // be released at zero amplitude. Never report it as a new attack.
        v.primary=false;
        v.hold=-1;
        v.fall=Math.min(v.fall,fade);
        v.life=Math.min(v.life,v.t+Math.floor(sr*.4));
      }
    }
    style=goal.style;
    shift=goal.transpose;
    arrangementId=score.id;
    events.length=beats.length=0;
    epoch++;
    kickIn=-1; rise=percussion=0;
    bar=-1;
    tick=15;
    changePending=false;
  }

  // Six four-bar sections: statement, response, clearing, variation, lift,
  // and recapitulation. Each pass chooses a new route through the middle.
  function harmony(beat) {
    bar++;
    if (bar%24===0) {
      // Each new arc has a different interior. Leave its first call intact.
      rotate=bar===0 ? 0 : Math.floor(variation()*3);
    }
    if (!(bar%4)) {
      part=Math.floor((bar%24)/4);
      if (part>=1 && part<=3) part=1+(part-1+rotate)%3;
      energy=[1,.87,.63,.84,1.04,.92][part];
      movement=[1,1.13,.68,.93,1.17,.85][part];
      lift=(variation()<.5 ? 1 : -1);
      colour=.94+.11*variation();
    }
    if (bar%2===0) breathe=bar>0 && variation()<.36;
    chordIndex=score.chords[bar%score.chords.length];
    chordName=transposeName(names[chordIndex],shift);
    chord=chords[chordIndex];
    const span=beat*4;
    const open=1-m.cloud;
    const shade=goal.family==='fog' || goal.family==='overcast';
    const dark=goal.family==='storm';
    if (goal.family==='fog' && !goal.day && !(bar%2)) {
      // A remote, slow-blooming fifth under the isolated piano line.
      play(0,'bow',chord[0]+19,.12,.042,beat*2.14,-.52,-3);
      play(0,'bow',chord[0]+12,.27,.054,beat*2.43,.46,3);
    }
    if (style==='ambient') {
      const width=.28+.26*m.wind+.12*m.room;
      const rise=(bar===0 ? .36 : .77)*(shade ? 1.52 : dark ? 1.26 : 1);
      const amp=(.88+energy*.12)*(.96+.1*m.damp);
      for (let k=1;k<5;k++) {
        if (k===3 && (part===2 || goal.family==='snow')) continue;
        const onset=rise*(.78+.11*k);
        const pan=k%2===0 ? width : -width;
        const top=(k===4 && (open>.65 || part===4)) ? 12 : 0;
        const pitch=chord[k]+top;
        for (const side of [-1,1]) note(0,pitch,rnd()*.078,
          amp*(k===1 ? .031 : k===2 ? .029 : top ? .013 : .021),onset,
          Math.max(.13,span-onset-.72),3.45+1.5*m.damp,pan+side*.16,side*(2.2+1.6*rnd()+m.wind*1.66),'',null,side<0);
      }
      note(1,chord[0],0,dark ? .143 : .108,.12+.14*(1-m.drive),span*.41,span*.72);
    } else if (style==='lofi') {
      note(1,chord[0],.018,.148,.018,.088,1.96);
    } else {
      note(1,chord[0],.025,.118,.011,.045,.62);
    }
  }

  let duet;
  // Shared subdivisions for the kit, bass, chords, and both soloists.
  // Lofi retains its swung eighths, Minimal keeps the quarter pulse straight.
  function pocket(beat,pos) {
    if (style==='lofi')
      return (pos%4===2 ? .061+score.feel*.21 : pos%2 ? .026 : 0)*beat;
    return pos%2 ? score.feel*beat*(style==='minimal' ? .5 : 1) : 0;
  }

  function melody(beat,position) {
    const {lead,reply}=duet;
    const j=lead.findIndex(e=>e.t===position);
    if (j<0) return;
    const {pitch,i,turn}=lead[j];
    const last=j===lead.length-1, first=j===0;
    const next=lead[j+1]?.t ?? reply[0]?.t ?? 32;
    const gap=(next-position)*.25;
    const span=beat*Math.min(last ? 1.7 : 2, gap*(last ? .94 : 1));
    const pan=-.27+.127*Math.sin(.78*i+bar*.23);
    const lag=pocket(beat,position)+(style==='lofi' ? .021 : .009);
    const statement=bar%6<2, accent=first ? 1.08 : last ? .98 : turn ? .86 : .91;
    const gain=.134*colour*(.88+.15*m.bright-.091*m.cold)*accent*(statement ? 1 : .88);
    play(2,city.voice,pitch,lag,gain,span,pan);
    // Keep characteristic gestures in a real gap. No chaser octave
    // landing under the following note or the next player's pickup.
    if (statement && !last && city.groove==='turn' && i===2 && gap>=.75 && part!==2) {
      const offset=city.voice==='lute' ? 1 : 2;
      play(2,city.voice,pitch+offset,lag+beat*.125,gain*.4,.11,pan-.08);
      play(2,city.voice,pitch,lag+beat*.25,gain*.51,.142,pan+.1);
    }
    if (statement && !turn && !last && city.groove==='weave' && i%2===0 && gap>=1 && part!==2)
      play(2,city.voice,pitch+(pitch<70 ? 12 : -12),lag+beat*.5,gain*.37,.16,.45);
    if (city.voice==='jazz' && (first || i===3 || last)) {
      for (let k=1;k<4;k++)
        play(2,'keys',chord[k],lag+.014*k,.032,span*.53,.04*k);
    } else if (city.voice==='slide' && first) {
      play(2,'guitar',pitch-12,lag+.015,.043,span,.15,0,false);
    }
  }

  function interplay(beat,position) {
    if(targetMix[2]===0)return;
    const pick=duet.echo.find(n=>n.t===position);
    if(pick){
      play(2,city.voice,pick.pitch,pocket(beat,position)+.012,.073*colour,pick.length*beat,-.24);
      return;
    }
    const e=duet.fills.find(n=>n.t===position);
    if(!e)return;
    const lag=pocket(beat,position)+.009;
    const weight=city.groove==='long' ? .62 : city.groove==='walk' ? .76 : .69;
    play(3,score.voice,e.pitch,lag,.134*e.strength*weight,e.length*beat,.39);
  }

  function answer(beat,position) {
    // A solo demonstration or a radio with the city muted can use the
    // whole weather score. In the ensemble follow the composed handoff.
    const alone=targetMix[2]===0 && targetMix[3]>0;
    const line=alone ? ((bar%4>=2 && score.response) ? score.response : score.answer) : duet.reply;
    const j=line.findIndex(e=>(alone ? e[0] : e.t)===position);
    if (j<0) return;
    const event=line[j];
    const {pitch:written,strength,length,i}=alone ?
      {pitch:event[1],strength:event[2],length:event[3],i:j} : event;
    const low=(city.notes[0]+city.notes[1]+city.notes[2])/3<65;
    const soft=city.groove==='long' || low, echo=bar%6>=4;
    const arp=score.voice==='harp';
    const pitch=written-(arp && low && goal.family==='clear' && !echo ? 12 : 0);
    const lag=pocket(beat,position)+.009;
    const pan=.37+.23*Math.sin(position*.49+bar*.61);
    const next=alone ? line[j+1]?.[0] : line[j+1]?.t;
    const answering=duet.echo.some(e=>e.t>position && e.t<(next ?? 32));
    const gap=((next ?? 32)-position)/4;
    const span=beat*Math.min(length,gap*1.15);
    const accent=echo ? 1.13 : part===5 ? .88 : 1;
    const shade=echo ? 1 : arp && soft ? .84 : soft && pitch+shift>73 ? .89 : 1;
    const gain=.134*strength*accent*shade*(score.voice==='strings' || score.voice==='organ' ? .86 : 1);
    play(3,score.voice,pitch,lag,gain,span,pan);
    if ((alone || !answering) && goal.family==='fog' && !goal.day && gap>=1)
      play(3,'felt',pitch-12,lag+.25*beat,gain*.41,span*1.15,-pan);
    if ((alone || !answering) && m.rain>.32 && i%3===0 && gap>=1 && part!==3 && next!=null)
      play(3,score.voice,pitch,lag+beat*.5,gain*(.17+.23*m.rain),.13,-pan*.38);
  }

  function accompaniment(beat,pos) {
    const lag=pocket(beat,pos);
    const walk=city.groove==='walk', strum=city.groove==='strum';
    const comp=score.comp.includes(pos);
    const fast=style==='minimal';
    const hush=goal.family==='fog' || goal.family==='snow';
    // In a quiet walking passage the comp carries a soft, two-note
    // pickup across the break. Keep the bass and drum patterns intact.
    if(walk && style==='lofi' && part===2 && (tick===10 || tick===14) &&
        !duet.lead.some(e=>Math.abs(e.t-pos)<2) && !duet.reply.some(e=>Math.abs(e.t-pos)<2))
      play(0,'keys',chord[tick===10 ? 3 : 2],lag+.012,.058,.37,.15);
    // Avoid extra chord stabs where the two players exchange the lead.
    // Keep the pulse, bass, downbeats and the city's own strumming pattern.
    const fill=pos>0 && tick%4!==0 && (duet.lead.some(e=>Math.abs(e.t-pos)<=1) ||
      duet.reply.some(e=>Math.abs(e.t-pos)<=1));
    const extra=comp || (m.wind>.62 && (tick===7 || tick===15)) || (part===4 && tick===10);
    const accents=(extra && !fill) || (strum && (tick===3 || tick===10));
    if (fast) {
      if (accents || tick%4===0 || tick%4===2 && part!==2) {
        const k=[1,3,2,4,1,2,3,2][tick>>1];
        const voice=accents && tick%2 && m.bright>.36 ? 12 : 0;
        note(0,chord[k]+voice,lag,.092*energy,.004,.016,.205+.115*m.damp,(k-2)*.202);
      }
    } else if (style==='lofi' || strum) {
      if (accents || tick===0) {
        const guitar=strum && style==='ambient';
        for (let k=1;k<=4;k++) {
          const len=tick===0 ? .67 : .24;
          const gain=(guitar ? .029 : k<3 ? .055 : .048)*energy;
          play(0,guitar ? 'guitar' : 'keys',chord[k],lag+.012*k,gain,len,(k-2.5)*.15);
        }
      }
    } else if (accents && (part!==2 || comp)) {
      const k=[2,4,3,1][(tick+bar)%4];
      const intro=goal.family==='overcast' ? 'felt' : goal.family==='storm' ? 'strings' : 'harp';
      const upper=(m.heat>.45 || m.light>.74) && k<=2 ? 12 : 0;
      const gain=hush ? .026 : .047;
      play(0,intro,chord[k]+upper,lag+.023,gain*energy,.42,.18*lift);
    }
    if (walk && tick && tick%4===0) {
      // Walk up from the bass note and approach the following harmony.
      const root=chord[0], next=chords[score.chords[(bar+1)%score.chords.length]][0];
      const third=[2,7,9].includes(root%12) ? 4 : 3;
      const approach=next+(next<root-2 ? 11 : -1);
      const pitch=tick===4 ? root+third : tick===8 ? root+7 : approach;
      note(1,pitch,.012,.096*energy,.021,.065,.88);
      return;
    }
    let found=false;
    for (const [at,delta,velocity] of score.bass) {
      if (at!==pos) continue;
      found=true;
      note(1,chord[0]+delta,lag+.018,.13*velocity*energy,.014,.034,fast ? .47 : .99);
    }
    if (found) return;
    if (fast && (tick%4===2 || tick===7 && part!==2)) {
      note(1,chord[0]+(tick===7 ? 12 : 0),lag,.149*energy,.007,.012,.32+.15*m.drive);
    }
  }

  function kit(kind,lag,gain,long=false) {
    if (kind==='kick') {
      note(4,32,lag,gain,.002,.012,long ? .52 : .36,0,0,kind);
      kickIn=Math.round(lag*sr);
    } else if (kind==='snare') note(4,54,lag,gain,.002,0,.245,-.03,0,kind);
    else note(4,91,lag,gain,.0016,0,long ? .223 : .076,.17,0,kind);
  }

  function groove(beat,position) {
    const accents=score.comp.includes(position);
    const sparse=part===2 || (part===5 && bar%4===3);
    const brisk=m.wind>.38 || m.rain>.55;
    const weight=(.87+.22*m.drive)*energy;
    if (style==='ambient') {
      if (tick%4===0 && (!sparse || tick===0))
        note(4,32,0,(tick%8===0 ? .104 : .052)*(.12+.88*m.drive)*energy,.026,.02,.65);
      if (accents && tick%4!==0 && !sparse)
        note(4,54,pocket(beat,position),(brisk ? .021 : .011)*movement,.008,.014,.18,.43*lift);
      return;
    }
    if (style==='lofi') {
      const lag=pocket(beat,position);
      if (tick===0 || !sparse && (tick===7 || tick===10 || (tick===14 && bar%2===1)))
        kit('kick',lag,(tick===0 ? .28 : .212)*weight);
      if (tick===4 || tick===12) kit('snare',.031*beat,.162*weight);
      if (!sparse && (tick%2===0 || tick===15 && bar%2 || accents && brisk))
        kit('hat',lag,(tick%4 ? .046 : .03)*movement,tick===14 && bar%2);
      return;
    }
    if (tick%4===0 && (!sparse || tick%8===0)) kit('kick',0,.28*weight,true);
    if (!sparse && (tick%4===2 || brisk && accents)) kit('hat',pocket(beat,position),.044*movement,tick%4===2);
    if (tick===4 || tick===12) kit('snare',.008,.064*weight);
  }

  function advance() {
    if (changePending) retune();
    tick=(tick+1)%16;
    const beat=60/m.bpm;
    if (tick===0) harmony(beat);
    // Mark the actual sixteenth boundary, including the first beat of a
    // retune. During tempo glides this can't be inferred from the target BPM.
    if (tracking && beats.length<128) beats.push({time:frames/sr,tick,bar});
    const pos=(bar%2)*16+tick;
    if (pos===0) duet=planDuet(city,score,bar,part,breathe,lift,goal.snow>.1);
    groove(beat,pos);
    accompaniment(beat,pos);
    melody(beat,pos);
    interplay(beat,pos);
    answer(beat,pos);
    return sr*beat/4;
  }

  // Worklet and fallback both synthesize in 128-sample blocks. All ongoing
  // DSP uses bounded rings and voice counts, regardless of listening duration.
  let elapsed=0, drops=0, sprinkleL=0, sprinkleR=0, tapCount=0;
  const len=Math.ceil(sr*.6), delayL=new Float32Array(len), delayR=new Float32Array(len);
  const delays=[.0433,.0479,.0531,.0593,.0677,.0719].map(seconds=>
    ({a:new Float32Array(Math.floor(sr*seconds)|1),j:0,v:0}));
  let loc=0,dl=0,dr=0,dWind=0,dRustle=0,dRain=0,dR=0,gust=0,gustGoal=.4,dcL=0,dcR=0;
  let attack=0,gustClock=0,toneL=0,toneR=0;
  const high=.84**(44100/sr),low=.989**(44100/sr),hat=.53**(44100/sr);
  const snap=.65**(44100/sr),body=.937**(44100/sr),ringDecay=Math.exp(-1/(sr*.0065));
  const release=Math.exp(-1/(sr*.099));
  const ramp=Math.round(sr*.005);
  let kickIn=-1, rise=0, stepUp=0;

  function render(left,right) {
    let melodicAttack=false;
    const n=left.length,d=n/sr,fade=1-Math.exp(-d/.48),slide=1-Math.exp(-d*15);
    if (stems.length<n*14) stems=new Float32Array(n*14);
    else stems.fill(0,0,n*14);
    for (let i=0;i<fields.length;i++) {
      const k=fields[i];
      m[k]+=(goal[k]-m[k])*(k==='bpm' ? 1-Math.exp(-d/1.19) : fade);
    }
    tape+=(Number(goal.style==='lofi')-tape)*fade;
    gate+=(Number(goal.style==='minimal')-gate)*fade;
    for (let i=0;i<mix.length;i++) {
      mix[i]+=(targetMix[i]-mix[i])*slide;
      level[i]*=Math.exp(-4*d);
    }
    while (countdown<=0) countdown+=advance();
    countdown-=n;
    const wash=m.rain+.26*m.snow;
    drops-=d;
    if (drops<=0) {
      if (wash>.014) {
        const pitch=scale[Math.floor(spray()*scale.length)]+(spray()<.67 ? 12 : 24);
        note(6,pitch,0,(.003+.017*spray()**3)*Math.sqrt(wash),.003,.001,
          .058+.32*spray()**2+m.snow*1.48,spray()*1.96-.98);
        drops+=.018-Math.log(.0001+.9999*spray())/(1+10*wash);
      } else drops=.05;
    }
    left.fill(0);right.fill(0);
    const wow=1+tape*(.0017*Math.sin(3.21*elapsed)+.00057*Math.sin(22.1*elapsed));
    for (let index=voices.length-1;index>=0;index--) {
      const v=voices[index],layer=v.layer;
      let {t,p,q,z,b,env,bend,noise,lo,mid,lfo}=v;
      const g=mix[layer],wl=v.lg*g,wr=v.rg*g,offset=layer*2*n;
      const step=v.s*(v.modulation ? wow : 1);
      const begin=Math.max(0,-t);
      // Delay may span multiple render blocks. Record the first actual sample
      // and omit detuned doubles, harmonics and muted channels. Continuous
      // air and rain noise show up only in the ordinary level meters.
      if (v.primary && t<=0 && begin<n) {
        if (pendingSolo===layer) setSolo(layer);
        if (tracking && targetMix[layer]>0 && g>0) {
          if (layer===2 || layer===3) melodicAttack=true;
          if (events.length===256) events.shift();
          events.push({time:(frames+begin)/sr,layer,pitch:v.pitch,duration:v.duration});
        }
      }
      for (let j=begin;j<n;j++) {
        if (t+j<v.hold) env=Math.min(1,env+v.inc);
        else env*=v.fall;
        const vibrato=sine[lfo&mask];
        lfo+=v.lfoStep;
        const f=step*(1+bend+v.vibrato*vibrato);
        p+=f; q+=f*v.pb; z+=f*v.pc;
        if (p>=size) p-=size;
        if (q>=size) q-=size;
        if (z>=size) z-=size;
        let y;
        if (v.drum) {
          noise=(Math.imul(noise,1664525)+1013904223)|0;
          const sample=noise/2147483648;
          lo=body*lo+(1-body)*sample;
          mid=snap*mid+(1-snap)*sample;
          if (v.drum==='snare') y=.59*sine[p&mask]*env*env+1.27*(mid-lo);
          else if (v.drum==='hat') y=(sample-mid)*.84;
          else y=sine[p&mask]+.18*bass[(p*2)&mask]+.02*sample*env;
        } else {
          const harmonic=sine[q&mask];
          y=v.table[(p+v.modulation*b*harmonic)&mask]+b*(harmonic+.39*sine[z&mask]);
          if (v.breath) {
            noise=(Math.imul(noise,1664525)+1013904223)|0;
            const sample=noise/2147483648;
            lo=body*lo+(1-body)*sample;
            mid=snap*mid+(1-snap)*sample;
            y+=v.breath*(mid-lo);
          }
          y*=1+v.trem*vibrato;
        }
        y*=env;
        left[j]+=y*wl; right[j]+=y*wr;
        stems[offset+j]+=y*wl; stems[offset+n+j]+=y*wr;
        b*=v.bb; bend*=v.slide;
      }
      t+=n;
      if (t>=v.life) {
        voices[index]=voices[voices.length-1]; voices.pop();
      } else {
        v.t=t; v.p=p; v.q=q; v.z=z; v.b=b; v.env=env; v.bend=bend;
        v.noise=noise; v.lo=lo; v.mid=mid; v.lfo=lfo;
      }
    }

    frames+=n;
    elapsed+=d; gustClock-=d;
    if (gustClock<=0) { gustGoal=.14+.86*spray(); gustClock=.46+2.24*spray(); }
    gust+=(gustGoal-gust)*(1-Math.exp(-d*1.33));
    const spread=Math.sin(elapsed*.53+2*gust);
    const breeze=(.003+.27*m.wind**1.65)*(.17+1.3*gust)*mix[5];
    const shower=m.rain*(.015+.02*gust)*mix[6];
    const oceanic=.011*(.6+.38*Math.cos(elapsed*.267)+.26*m.damp)*mix[5];
    const damp=.16+.19*m.bright, reverb=.52+.26*m.room+.052*m.damp-.23*tape-.16*gate;
    const wet=(.096+.19*m.room)*(1-.64*tape-.42*gate);
    const feedback=(.098+.25*m.room)*(1-.69*tape-.32*gate);
    const copy=1-hat;
    for (let i=0;i<n;i++) {
      const a=noiseSample()*2-1,c=noiseSample()*2-1;
      dWind=low*dWind+(1-low)*a; dRustle=low*dRustle+(1-low)*c;
      dRain=high*dRain+(1-high)*a; dR=high*dR+(1-high)*c;
      if (--tapCount<0) {
        tapCount=sr*(.001-Math.log(.0001+spray()*.9999)/(68+135*m.rain));
        const impact=shower*(.12+2.05*spray()**4);
        if (spray()<.5) sprinkleL+=impact; else sprinkleR+=impact;
      }
      sprinkleL*=ringDecay; sprinkleR*=ringDecay;
      const airL=dWind*breeze*(1+.37*spread)+dRain*oceanic;
      const airR=dRustle*breeze*(1-.37*spread)+dR*oceanic;
      const rainL=sprinkleL*(a-dRain)*.37+shower*(dR+a*.12);
      const rainR=sprinkleR*(c-dR)*.37+shower*(dRain+c*.12);
      stems[10*n+i]=airL; stems[11*n+i]=airR;
      stems[12*n+i]+=rainL; stems[13*n+i]+=rainR;
      // Start the sidechain at the sounding kick, not at scheduling
      // time. Keep the sidechain on bass and chords. The city and
      // weather parts keep their own envelopes across the kick.
      if (kickIn===0) { rise=ramp; stepUp=(1-percussion)/ramp; }
      if (kickIn>=0) kickIn--;
      if (rise>0) { percussion+=stepUp; rise--; }
      else percussion*=release;
      const duck=(.52*gate+.195*tape)*mix[4]*percussion;
      const passL=stems[8*n+i]+stems[4*n+i]+stems[6*n+i];
      const passR=stems[9*n+i]+stems[5*n+i]+stems[7*n+i];
      const dryL=left[i]+(passL-left[i])*duck+airL+rainL;
      const dryR=right[i]+(passR-right[i])*duck+airR+rainR;
      let mL=loc-((sr*.583)|0),mR=loc-((sr*.436)|0);
      if (mL<0) mL+=len;
      if (mR<0) mR+=len;
      dl+=.217*(delayL[mL]-dl); dr+=.217*(delayR[mR]-dr);
      delayL[loc]=dryL+.37*dr; delayR[loc]=dryR+.35*dl;
      if (++loc===len) loc=0;
      // A damped, energy-preserving Householder feedback network.
      let sum=0,l=0,r=0;
      for (let k=0;k<6;k++) {
        const e=delays[k]; e.v+=damp*(e.a[e.j]-e.v);
        sum+=e.v; if (k%2) l+=e.v; else r+=e.v;
      }
      sum/=3;
      for (let k=0;k<6;k++) {
        const e=delays[k];
        e.a[e.j]=(k%2 ? dryL : dryR)*.36+reverb*(e.v-sum);
        if (++e.j===e.a.length) e.j=0;
      }
      let outL=dryL+feedback*dr+wet*l,outR=dryR+feedback*dl+wet*r;
      toneL+=copy*(outL-toneL); toneR+=copy*(outR-toneR);
      outL+=tape*(toneL-outL); outR+=tape*(toneR-outR);
      dcL+=.0019*(outL-dcL); dcR+=.0019*(outR-dcR);
      attack=Math.min(1,attack+5/sr);
      const gain=(1.22+.075*tape+.136*gate)*attack;
      const x=(outL-dcL)*gain,y=(outR-dcR)*gain;
      left[i]=x/Math.sqrt(1+1.32*x*x); right[i]=y/Math.sqrt(1+1.32*y*y);
    }
    for (let k=0;k<7;k++) {
      let peak=0;
      for (let j=2*k*n;j<2*(k+1)*n;j++) peak=Math.max(peak,Math.abs(stems[j]));
      level[k]=Math.max(level[k],Math.min(1,peak*trim[k]));
    }
    return melodicAttack;
  }

  function setWeather(w) {
    const next=weatherScore(w), phrase=cityPhrase(w);
    const nextScore=scoreFor(w,next);
    if (phrase.id!==city.id || next.style!==goal.style || next.day!==goal.day ||
        next.family!==goal.family || score.id!==nextScore.id ||
        Math.abs(next.rain-goal.rain)>.3 || Math.abs(next.snow-goal.snow)>.3 ||
        Math.abs(next.wind-goal.wind)>.35 || Math.abs(next.bright-goal.bright)>.25) {
      changePending=true;
    }
    score=nextScore;
    city=phrase;
    goal=next;
  }
  function applyMix() {
    for (let i=0;i<mix.length;i++) {
      targetMix[i]=solo===null || i===solo ? savedMix[i] : 0;
      if (!elapsed) mix[i]=targetMix[i];
    }
    // A mute can land between a render block and its next meter message.
    if (events.length) events=events.filter(e=>targetMix[e.layer]>0);
  }
  function setLevels(arr) {
    for (let i=0;i<mix.length;i++) if (Number.isFinite(arr[i])) {
      savedMix[i]=Math.max(0,Math.min(1,arr[i]));
    }
    applyMix();
  }
  function setSolo(layer) {
    if (layer!==null && layer!==2 && layer!==3) return;
    // A pickup may itself be delayed within the bar. Wait for the actual
    // first attack, independently of UI refresh, visibility and tempo.
    pendingSolo=layer===2 && bar%6>=4 ? 2 : null;
    solo=pendingSolo===null ? layer : null;
    applyMix();
  }
  function setTracking(value) {
    tracking=value;
    if (!tracking) events.length=beats.length=0;
  }
  function meters() {
    // Send only new attacks to the UI. Voices can start within the same block
    // in a different order from the oscillator loop.
    const batch=events, grid=beats;
    events=[]; beats=[];
    return {levels:level.slice(),bpm:m.bpm,voices:voices.length,chord:chordName,
      bar,tick,part,arrangementId,solo,pendingSolo,epoch,time:frames/sr,
      beats:grid,events:batch.sort((a,b)=>a.time-b.time)};
  }
  return {render,setWeather,setLevels,setSolo,setTracking,meters};
}

if (typeof AudioWorkletProcessor!=='undefined') {
  class PangeaProcessor extends AudioWorkletProcessor {
    constructor({processorOptions:options}) {
      super();
      this.engine=createMusic(sampleRate,options.weather,options.seed);
      this.engine.setLevels(options.levels);
      this.engine.setSolo(options.solo ?? null);
      this.visible=options.visible ?? true;
      this.tracking=options.tracking ?? true;
      this.engine.setTracking(this.visible && this.tracking);
      this.frames=0;
      this.port.onmessage=({data})=>{
        if (data.close) this.engine=null;
        if (data.weather) this.engine?.setWeather(data.weather);
        if (data.levels) this.engine?.setLevels(data.levels);
        if ('solo' in data) this.engine?.setSolo(data.solo);
        if ('visible' in data) this.visible=data.visible;
        if ('tracking' in data) this.tracking=data.tracking;
        this.engine?.setTracking(this.visible && this.tracking);
      };
    }
    process(_,outputs) {
      if (!this.engine) return false;
      const [l,r]=outputs[0];
      if (!l||!r) return true;
      const attack=this.engine.render(l,r);
      this.frames-=l.length;
      // Send a melodic attack with its own render block. The other meters
      // can still update at 12 Hz, even during a fast run of notes.
      if (this.visible && (attack || this.frames<=0)) {
        const packet=this.engine.meters();
        packet.scoreOnly=this.frames>0;
        if (!packet.scoreOnly) this.frames=sampleRate/12;
        if (typeof currentFrame==='number') packet.contextEnd=(currentFrame+l.length)/sampleRate;
        this.port.postMessage(packet);
      }
      return true;
    }
  }
  registerProcessor('pangea-music',PangeaProcessor);
}
