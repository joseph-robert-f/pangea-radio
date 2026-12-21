// The browser and the audio worklet import the same self-contained score.
export function weatherScore(w) {
  const unit = x => Math.min(1, Math.max(0, x));
  const style = w.style === 'lofi' || w.style === 'minimal' ? w.style : 'ambient';
  const day = Number(w.day), cloud = unit(w.cloud / 100), sun = day * (1 - cloud);
  const cold = unit((17 - w.temp) / 22), wind = unit((w.wind - 1) / 36), damp = unit(w.humidity / 100);
  const storm = w.code >= 95;
  const snowCode = (w.code >= 71 && w.code <= 77) || w.code === 85 || w.code === 86;
  const rainCode = (w.code >= 51 && w.code <= 67) || (w.code >= 80 && w.code <= 82);
  const snow = unit(Math.sqrt(w.snow * 3600 / w.interval * .54) + (snowCode ? .23 : 0));
  const rain = unit(Math.sqrt(w.rain * 3600 / w.interval / 6) + (rainCode ? .14 : storm ? .33 : 0));
  const bright = unit(.11 + .33*day + .5*sun + .074*(1-cold) - .25*rain - .08*cloud);
  const drive = unit(.06 + .41*wind + .42*sun + .17*day + .12*rain - .14*snow + .19*Number(storm));
  const bpm = Math.round(style === 'minimal' ? 98 + 13*sun + 14*wind + 5*day + 4*rain - 5*snow :
    style === 'lofi' ? 67 + 14*sun + 10*wind + 4*day + 3*rain - 4*snow :
    54 + 23*sun + 22*wind + 6*day + 5*rain - 6*snow);
  const title = storm ? 'Thunderstorm' : snow>.06 ? 'Snowfall' : rain>.05 ? (w.temp<11 ? 'Cold rain' : day ? 'Soft rain' : 'Night rain') :
    !day ? (wind>.45 ? 'Night wind' : cloud>.85 ? 'Overcast night' : 'Still night') : w.code===45||w.code===48 ? 'Mist' :
    wind>.65 ? 'High winds' : cloud<.28 ? (cold>.59 ? 'Winter sun' : 'Sunlit skies') : cloud<.67 ? 'Broken clouds' : 'Overcast';
  const cue = storm ? 'Storms bring patter and extra chimes.' :
    snow>.06 ? 'Snow slows the beat and lets bells linger.' :
    rain>.05 ? 'Rain adds stereo patter and extra chimes.' :
    wind>.45 ? 'Wind lifts the tempo and swells in stereo.' :
    !day ? 'Night softens the keys and slows the beat.' :
    cold>.55 ? 'Cold air softens the melody.' :
    cloud>.45 ? 'Clouds dim the keys and ease the tempo.' : 'Sunlight brightens the keys and lifts the tempo.';
  return {style, day, cloud, cold, sun, wind, damp, snow, rain, bright, drive, bpm, title, cue};
}

// Each city owns a six-note call. Keep the name and coarse coordinates
// independent of the session's random seed, forecast and style. A pentatonic
// scale lets the call travel across contrasting chords without losing its shape.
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
export function cityPhrase({city='',lat=0,lon=0}) {
  const name = city.trim().normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  const key = [name, Math.round(lat), Math.round(lon)].join('|');
  let id = 2166136261;
  for (let i=0; i<key.length; i++) id = Math.imul(id ^ key.charCodeAt(i), 16777619);
  const origin = 6 + ((id>>>8) % 5);
  const contour = contours[(id>>>16) % contours.length];
  const degrees = contour.map((offset,i) => origin + offset + (i===4 ? ((id>>>24)%3)-1 : 0));
  return {id, degrees, ticks:rhythms[(id>>>4)%rhythms.length].slice()};
}

// Low root, then four playable chord tones. Each pair of bars has a melody
// and a response. The voicings move independently of the city's six pitches.
const chords = [
  [38,45,54,61,64], [33,45,52,59,64], [35,42,50,57,66], [31,43,54,59,62],
  [40,47,55,62,66], [30,42,52,57,61], [31,47,54,57,62], [33,40,50,54,61],
  [35,50,57,61,64], [33,50,55,59,64], [38,50,57,64,69], [35,47,54,59,66],
  [40,52,59,66,71], [33,45,52,57,64],
];
const names = ['Dmaj9','Asus2','Bm7','Gmaj7','Em9','F♯m7','Gmaj9','Dmaj9/A',
  'Bm11','A9sus4','Dsus2','B5','Esus2','A5'];
const progressions = {
  ambient: [
    [[0,3,2,1],[3,0,4,7],[0,7,3,4],[3,1,5,2]],
    [[2,3,5,4],[4,2,3,1],[5,3,2,2],[2,5,3,4]],
  ],
  lofi: [
    [[6,5,4,9],[0,7,6,9],[6,9,0,8],[0,8,4,9]],
    [[8,5,6,4],[4,5,8,8],[2,5,4,6],[8,7,6,5]],
  ],
  minimal: [
    [[10,10,13,12],[13,13,10,10],[10,13,11,12]],
    [[11,11,13,12],[12,12,11,11],[11,12,10,13]],
  ],
};
const fields = ['day','wind','cold','damp','bright','drive','rain','snow','bpm','sun','cloud'];

export function createMusic(sampleRate, weather, seed) {
  const sr = sampleRate, tau = 2*Math.PI, size = 4096, mask = size-1;
  let randomState = (Number(seed)>>>0) || 1628609;
  function rnd() {
    randomState ^= randomState<<13;
    randomState ^= randomState>>>17;
    randomState ^= randomState<<5;
    return (randomState>>>0)/4294967296;
  }
  const choose = a => a[Math.floor(rnd()*a.length)];
  const sine = new Float32Array(size), silk = new Float32Array(size);
  const bass = new Float32Array(size), reed = new Float32Array(size);
  for (let j=0; j<size; j++) {
    const p = tau*j/size;
    sine[j] = Math.sin(p);
    silk[j] = .76*sine[j]+.165*Math.sin(2*p)+.088*Math.sin(3*p)+.034*Math.sin(4*p)+.018*Math.sin(p*6);
    bass[j] = .85*sine[j]+.145*Math.sin(p*2)+.084*Math.sin(p*3);
    reed[j] = .72*sine[j]+.19*Math.sin(2*p)-.22*Math.sin(3*p)+.13*Math.sin(5*p)-.058*Math.sin(7*p);
  }

  const targetMix = Array(7).fill(1), mix = targetMix.slice(), level = Array(7).fill(0);
  // Stereo peak meters before the shared room. The trims compensate for
  // the different dynamic ranges of each instrument.
  const trim = [5,8,8,16,6,15,17];
  let stems = new Float32Array(14*128);
  let goal = weatherScore(weather), m = {...goal};
  let city = cityPhrase(weather), style = goal.style;
  let tape = Number(style==='lofi'), gate = Number(style==='minimal');
  let chord, chordIndex = -1, path, answer, bar = -1, tick = 15, countdown = 0;
  let changePending = false, percussion = 0;
  const voices = [];

  // All pitched sounds have separate pitch, envelope, brightness and stereo
  // trajectories. The initial partials distinguish piano felt, tines and plucks.
  function note(layer,key,start,amplitude,attack,hold,decay,pan=0,cents=0,drum='') {
    if (amplitude<.0003 || voices.length>=100) return;
    const hz=440*2**((key-69+cents/100)/12), s=size*hz/sr;
    const a=Math.min(1,Math.max(-1,pan));
    const lg=amplitude*Math.sqrt(.5-a*.48), rg=amplitude*Math.sqrt(.5+a*.48);
    const elect = style==='minimal', vinyl = style==='lofi';
    const table = layer===1 ? bass : layer===0 ? (elect ? reed : vinyl ? sine : silk) :
      layer===2 && elect ? reed : sine;
    const partial = layer===3 ? 2.009 : layer===6 ? 2.32 : layer===2 ? 2.0018 : 1.003;
    const hf = layer===3 ? 4.176 : layer===2 ? 3.006 : layer===6 ? 3.05 : 3;
    const bend = drum==='kick' ? 2.45 : layer===4 ? .24 : layer===6 ? .016 : layer===2 ? .003 : layer===3 ? .008 : 0;
    const b = layer===2 ? .12+.245*m.bright : layer===3 ? .25+.14*m.bright :
      layer===6 ? .29 : .017+.11*m.bright;
    const p = drum ? 0 : rnd()*size;
    voices.push({
      layer, t:-Math.floor(start*sr), hold:Math.floor((attack+hold)*sr),
      life:Math.floor((hold+attack+decay*1.47)*sr), inc:1/Math.max(1,attack*sr),
      p, q:p*.49, z:0, s, table, lg, rg, env:0, fall:Math.exp(-5/(sr*decay)),
      pb:partial, pc:hf, b, bb:Math.exp(-4.8/(sr*Math.max(.035,decay*.48+hold))),
      bend, slide:Math.exp(-1/((layer===4 ? .018 : layer===6 ? .009 : .056)*sr)),
      modulation:vinyl && (layer===2 || layer===0) ? (layer===2 ? .24 : .11)*size : 0,
      drum, noise:(rnd()*4294967296)|0, lo:0, mid:0,
    });
  }

  // Move to the new phrase on the next sixteenth. Retire scheduled notes
  // and release all sounding oscillators in place, leaving delay tails intact.
  function retune() {
    const fade = Math.exp(-5/(sr*.24));
    for (let i=voices.length-1; i>=0; i--) {
      const v=voices[i];
      if (v.t<0) voices.splice(i,1);
      else {
        v.hold=-1;
        v.fall=Math.min(v.fall,fade);
        v.life=Math.min(v.life,v.t+Math.floor(sr*.4));
      }
    }
    style=goal.style;
    bar=-1;
    tick=15;
    changePending=false;
  }

  function harmony(beat) {
    bar++;
    if (!(bar%4)) {
      const bright = goal.day && rnd()<.28+.72*goal.bright;
      path=choose(progressions[style][bright ? 0 : 1]);
    }
    chordIndex=path[bar%4];
    chord=chords[chordIndex];
    if (!(bar%2)) answer=choose([-2,-1,1,2]);

    if (style==='ambient') {
      const span=beat*4, width=.27+.27*rnd();
      for (let k=1;k<5;k++) {
        const rise=bar===0 ? .27+.09*k : .65+.31*rnd();
        const pan=k%2===0 ? width : -width;
        const amp=(k===1 ? .039 : k===2 ? .034 : .026)*(1.13-.21*m.bright);
        for (const side of [-1,1]) note(0,chord[k],rnd()*.12,amp,rise,
          Math.max(.13,span-rise-.64),3.9+1.4*m.damp,pan+side*.21,side*(2.4+1.7*rnd()+m.wind*1.8));
      }
      note(1,chord[0],0,.122,.21+.28*(1-m.drive),span*.52,span*.75);
    }
    if (bar===0 || rnd()<.32+.28*m.rain) {
      note(3,chord[4]+12,.09,style==='ambient' ? .045 : .024,
        .031,.02,2.75+1.5*m.cold+1.4*m.snow,-.43);
    }
  }

  function melody(beat,position) {
    const ix=city.ticks.indexOf(position);
    if (ix===-1) return;
    // A, answer, excursion, return. The first three notes are landmarks.
    const form=(bar>>1)%4;
    let degree=city.degrees[ix];
    if (form===1 && ix>2) degree+=answer;
    if (form===2) degree=city.degrees[5-ix]+answer;
    if (form===3 && ix===4) degree+=answer;
    degree=Math.min(16,Math.max(0,degree));
    const pitch=scale[degree];
    const pan=.34*Math.sin(.84*ix);
    const gain=(1-.25*m.cold)*(.8+.22*m.bright)*(ix===0 ? 1.12 : ix===5 ? .93 : 1);
    if (style==='ambient') {
      note(2,pitch,.015,.132*gain,.012+.023*(1-m.bright),.07,2.75+1.8*m.damp,pan);
      note(2,pitch,.022,.029*gain,.02,.1,2.97,-pan,4.1);
    } else if (style==='lofi') {
      const lag=(position%2 ? .052 : .012)*beat;
      note(2,pitch,lag,.137*gain,.007,.022,1.5+beat*.38,pan);
      if (ix===0 || ix===3) note(2,pitch-12,lag+.007,.041*gain,.009,.04,1.28,-pan);
    } else {
      note(2,pitch,0,.142*gain,.004,.015,.51+.28*m.bright,pan);
      note(2,pitch+12,beat*.75,.039*gain,.003,.003,.38,-pan);
    }
  }

  function kit(kind,lag,gain,long=false) {
    if (kind==='kick') {
      note(4,32,lag,gain,.002,.012,long ? .52 : .36,0,0,kind);
      percussion=1;
    } else if (kind==='snare') note(4,54,lag,gain,.002,0,.245,-.03,0,kind);
    else note(4,91,lag,gain,.0016,0,long ? .223 : .076,.17,0,kind);
  }

  function groove(beat) {
    if (style==='ambient') {
      if (tick===8 || tick===12 && rnd()<m.drive)
        note(1,chord[0]+(tick===8 ? 12 : 7),0,.041,.037,.09,1.3,.05);
      if (tick%4===0) note(4,32,0,(tick%8===0 ? .106 : .051)*m.drive,.028,.019,.73);
      return;
    }

    if (style==='lofi') {
      // A slightly late backbeat, swung eighths, and short voiced key stabs.
      const lag=(tick%4===2 ? .071 : tick%2 ? .035 : 0)*beat;
      if (tick===0 || tick===7 || tick===10 || (tick===14 && bar%2===1))
        kit('kick',lag,tick===0 ? .28 : .212);
      if (tick===4 || tick===12) kit('snare',.031*beat,.162);
      if (tick%2===0 || tick===15 && bar%2)
        kit('hat',lag,tick%4 ? .046 : .031,tick===14 && bar%2);
      if (tick===0 || tick===7 || tick===12 && !(bar%2)) {
        for (let k=1;k<=4;k++) {
          note(0,chord[k],lag+.021+.011*k,k<3 ? .063 : .058,
            .014,.08,tick===0 ? 2.12 : 1.26,(k-2.5)*.15,1.3*k-3);
        }
      }
      if (tick===0 || tick===6 || tick===10 || tick===15 && bar%2===1) {
        const offset=tick===6 ? 7 : tick===15 ? 12 : 0;
        note(1,chord[0]+offset,lag+.025,.134,.017,.073,tick===0 ? 1.54 : .88);
      }
      return;
    }

    // Four-on-the-floor, alternating octaves, offbeat hats and a gated arp.
    if (tick%4===0) kit('kick',0,.28,true);
    if (tick%4===2) kit('hat',0,.046,true);
    if (tick===4 || tick===12) kit('snare',.008,.066);
    if (tick%4===2 || tick===7 || tick===13) {
      const bassStep=tick===7 ? 12 : tick===13 ? 7 : 0;
      note(1,chord[0]+bassStep,0,.17,.006,.013,.28+.19*m.drive);
    }
    if (tick%2===0 || tick===3 || tick===11 || tick===15 && bar%2) {
      const k=[1,3,2,4,1,2,3,2][(tick>>1)];
      note(0,chord[k]+(tick%2 ? 12 : 0),0,.096,.003,.015,.197+.115*m.damp,(k-2)*.202);
    }
    if (tick===3 || tick===11) note(3,chord[2]+12,0,.046,.006,.006,.62+m.snow,-.38);
  }

  function advance() {
    if (changePending) retune();
    tick=(tick+1)%16;
    const beat=60/m.bpm;
    if (tick===0) harmony(beat);
    groove(beat);
    melody(beat,(bar%2)*16+tick);
    if (tick!==0 && rnd()<(.019+.05*m.sun+.19*m.rain+.107*m.snow)) {
      const pitch=choose([chord[4],chord[3],scale[7+Math.floor(rnd()*4)]])+12;
      note(3,pitch,rnd()*.068,.021+.019*rnd(),.018,.024,2.62+1.65*m.cold+1.4*m.snow,rnd()*1.4-.7);
    }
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

  function render(left,right) {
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
        const pitch=choose(scale)+choose([12,12,24]);
        note(6,pitch,0,(.003+.017*rnd()**3)*Math.sqrt(wash),.003,.001,
          .058+.32*rnd()**2+m.snow*1.48,rnd()*1.96-.98);
        drops+=.018-Math.log(.0001+.9999*rnd())/(1+10*wash);
      } else drops=.05;
    }
    left.fill(0);right.fill(0);
    const wow=1+tape*(.0017*Math.sin(3.21*elapsed)+.00057*Math.sin(22.1*elapsed));
    for (let index=voices.length-1;index>=0;index--) {
      const v=voices[index],layer=v.layer;
      let {t,p,q,z,b,env,bend,noise,lo,mid}=v;
      const g=mix[layer],wl=v.lg*g,wr=v.rg*g,offset=layer*2*n;
      const step=v.s*(v.modulation ? wow : 1);
      const begin=Math.max(0,-t);
      for (let j=begin;j<n;j++) {
        if (t+j<v.hold) env=Math.min(1,env+v.inc);
        else env*=v.fall;
        const f=step*(1+bend);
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
        v.noise=noise; v.lo=lo; v.mid=mid;
      }
    }

    elapsed+=d; gustClock-=d;
    if (gustClock<=0) { gustGoal=.14+.86*rnd(); gustClock=.46+2.24*rnd(); }
    gust+=(gustGoal-gust)*(1-Math.exp(-d*1.33));
    const spread=Math.sin(elapsed*.53+2*gust);
    const breeze=(.003+.32*m.wind**1.65)*(.17+1.3*gust)*mix[5];
    const shower=m.rain*(.023+.03*gust)*mix[6];
    const oceanic=.011*(.6+.38*Math.cos(elapsed*.267)+.26*m.damp)*mix[5];
    const damp=.16+.19*m.bright, reverb=.66+.10*m.damp-.29*tape-.22*gate;
    const wet=.19+.058*m.damp-.168*tape-.113*gate;
    const feedback=.22-.15*tape-.08*gate;
    const copy=1-hat;
    for (let i=0;i<n;i++) {
      const a=rnd()*2-1,c=rnd()*2-1;
      dWind=low*dWind+(1-low)*a; dRustle=low*dRustle+(1-low)*c;
      dRain=high*dRain+(1-high)*a; dR=high*dR+(1-high)*c;
      if (--tapCount<0) {
        tapCount=sr*(.001-Math.log(.0001+rnd()*.9999)/(68+135*m.rain));
        const impact=shower*(.12+2.05*rnd()**4);
        if (rnd()<.5) sprinkleL+=impact; else sprinkleR+=impact;
      }
      sprinkleL*=ringDecay; sprinkleR*=ringDecay;
      const airL=dWind*breeze*(1+.37*spread)+dRain*oceanic;
      const airR=dRustle*breeze*(1-.37*spread)+dR*oceanic;
      const rainL=sprinkleL*(a-dRain)*.37+shower*(dR+a*.12);
      const rainR=sprinkleR*(c-dR)*.37+shower*(dRain+c*.12);
      stems[10*n+i]=airL; stems[11*n+i]=airR;
      stems[12*n+i]+=rainL; stems[13*n+i]+=rainR;
      // Minimal ducks pitched voices against the kick. If the pulse layer
      // is muted, sidechain ducking goes away with it.
      const duck=(.52*gate+.195*tape)*mix[4]*percussion;
      percussion*=release;
      const dryL=left[i]+(stems[8*n+i]-left[i])*duck+airL+rainL;
      const dryR=right[i]+(stems[9*n+i]-right[i])*duck+airR+rainR;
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
  }

  function setWeather(w) {
    const next=weatherScore(w), phrase=cityPhrase(w);
    if (phrase.id!==city.id || next.style!==goal.style || next.day!==goal.day ||
        Math.abs(next.rain-goal.rain)>.3 || Math.abs(next.snow-goal.snow)>.3 ||
        Math.abs(next.wind-goal.wind)>.35 || Math.abs(next.bright-goal.bright)>.25) {
      changePending=true;
    }
    city=phrase;
    goal=next;
  }
  function setLevels(arr) {
    for (let i=0;i<mix.length;i++) if (Number.isFinite(arr[i])) {
      targetMix[i]=Math.max(0,Math.min(1,arr[i]));
      if (!elapsed) mix[i]=targetMix[i];
    }
  }
  function meters() {
    return {levels:level.slice(),bpm:m.bpm,voices:voices.length,chord:names[chordIndex]||'—'};
  }
  return {render,setWeather,setLevels,meters};
}

if (typeof AudioWorkletProcessor!=='undefined') {
  class PangeaProcessor extends AudioWorkletProcessor {
    constructor({processorOptions:options}) {
      super();
      this.engine=createMusic(sampleRate,options.weather,options.seed);
      this.engine.setLevels(options.levels);
      this.visible=true;
      this.frames=0;
      this.port.onmessage=({data})=>{
        if (data.close) this.engine=null;
        if (data.weather) this.engine?.setWeather(data.weather);
        if (data.levels) this.engine?.setLevels(data.levels);
        if ('visible' in data) this.visible=data.visible;
      };
    }
    process(_,outputs) {
      if (!this.engine) return false;
      const [l,r]=outputs[0];
      if (!l||!r) return true;
      this.engine.render(l,r);
      this.frames-=l.length;
      if (this.visible&&this.frames<=0) {
        this.frames=sampleRate/12;
        this.port.postMessage(this.engine.meters());
      }
      return true;
    }
  }
  registerProcessor('pangea-music',PangeaProcessor);
}
