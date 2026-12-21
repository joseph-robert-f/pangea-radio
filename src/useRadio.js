import { useCallback, useEffect, useRef, useState } from 'react';
import { createMusic, weatherScore } from './music.js';

const savedMix = 'pangea.radio.mix.v1';
const unity = () => Array(7).fill(1);
const silence = () => Array(7).fill(0);
const clamp = value => Math.max(0, Math.min(1, value));
const defaultVolume = 0.72;

// At zero, undo the whole drag or held key on unmute, including any intermediate steps.
function rememberedGain(level, start, previous) {
  return level || (Number.isFinite(start) && clamp(start)) || previous;
}

function preferences() {
  let prefs;
  try { prefs = JSON.parse(localStorage.getItem(savedMix)); } catch {}
  const volume = Number.isFinite(prefs?.volume) ? clamp(prefs.volume) : defaultVolume;
  const levels = unity().map((v, i) =>
    Number.isFinite(prefs?.levels?.[i]) ? clamp(prefs.levels[i]) : v);
  const previous = levels.map((v,i) => v || (Number.isFinite(prefs?.previous?.[i]) && clamp(prefs.previous[i])) || 1);
  // Muting keeps the gain to restore. Older saves stored zero instead.
  return {volume:volume || defaultVolume, levels, previous, muted: prefs?.muted === true || volume === 0};
}

// Keep one transport and one synthesis graph across weather and UI changes.
// The audio context's clock excludes time spent paused or interrupted.
function transport(publish, eventRef) {
  let context, source, analyser, master, engine, weather, mixer;
  let disposed = false, wanted = false, loading = false, active = false;
  // Only explicit Play or station selection can reclaim playback from a
  // clip. Keep this guard here so media events see it before React renders.
  let preview = null;
  let elapsed = 0, since = 0, suspendTimer, startupTimer, attempt = 0;
  let session, oldAudioType;
  let requestedSolo=null, lastBar=-1, lastEpoch=-1;
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  const seconds = () => Math.floor(elapsed + (active ? context.currentTime - since : 0));

  function volume() {
    if (!master) return;
    const value = active && !mixer.muted ? mixer.volume : 0;
    master.gain.setTargetAtTime(value, context.currentTime, .029);
  }

  function tracking() {
    const enabled=active && !mixer.muted;
    source?.port?.postMessage({tracking:enabled,visible:!document.hidden});
    engine?.setTracking(enabled && !document.hidden);
    if (document.hidden || mixer.muted) clearEvents();
  }

  function clearEvents() {
    eventRef.current={time:0,stamp:performance.now(),beats:[],events:[]};
  }

  function metadata() {
    if (!session || !window.MediaMetadata) return;
    try {
      const status = {
        live:'Live weather', stale:'Last reading', loading:'Tuning in',
        offline:'Weather unavailable', preset:'Weather preset',
      }[weather.status] || 'Weather';
      const style = ({lofi:'Lo-fi',minimal:'Minimal'})[weather.style] || 'Ambient';
      const conditions = ['loading', 'offline'].includes(weather.status)
        ? status : weather.presetName || weatherScore(weather).title;
      session.metadata = new MediaMetadata({
        title: [weather.city, conditions].filter(Boolean).join(' · '),
        artist: 'Pangea Radio',
        album: style + ' · ' + status,
      });
    } catch {}
  }

  function mediaState(state) {
    if (session) try { session.playbackState = state; } catch {}
  }

  function onMeters(data) {
    if (active && !document.hidden) {
      const {bar,tick,part,arrangementId,solo,pendingSolo,epoch,time,events,beats=[]}=data;
      // Messages sent just before a change of solo can be in flight. A stale
      // report must never re-arm an already cancelled solo.
      const inSync=(pendingSolo ?? solo)===requestedSolo;
      const last=eventRef.current;
      const continuous=epoch===lastEpoch && last.time<=time;
      const history=continuous ? last.events : [];
      const audible=e=>e.time>=time-12 && mixer.levels[e.layer]>0 && (solo===null || solo===e.layer);
      // Map the worklet's block to the output clock. On a Bluetooth
      // route the sound may still be waiting in the device buffer.
      const stamp=performance.now();
      let delay=.09; // ScriptProcessor batches about 85 ms of events.
      if (Number.isFinite(data.contextEnd)) {
        const output=context.getOutputTimestamp?.();
        const age=(stamp-output?.performanceTime)/1000;
        delay=output?.contextTime>0 && age>=0 && age<.2
          ? Math.max(-.1, Math.min(.5, data.contextEnd-output.contextTime-age))
          : Math.min(.5, (context.baseLatency||0)+(context.outputLatency||0)+.012);
      }
      eventRef.current={time,stamp,delay,
        beats:mixer.muted ? [] : (continuous?last.beats:[]).concat(beats).filter(b=>b.time>=time-12).slice(-128),
        events:mixer.muted || !inSync ? [] : history.concat(events).filter(audible).slice(-256)};
      // The canvas reads eventRef on its next frame. Avoid an extra
      // React render for note packets between ordinary meter updates.
      if (data.scoreOnly && continuous && lastBar===bar) return;
      lastEpoch=epoch;
      lastBar=bar;
      publish({meters:data.levels, chord:data.chord, bpm:Math.round(data.bpm), seconds:seconds(),
        bar,tick,part,arrangementId,...(inSync ? {solo,pendingSolo} : {})});
    }
  }

  function stopSource() {
    if (!source) return;
    clearEvents();
    lastBar=lastEpoch=-1;
    if (source.port) {
      source.onprocessorerror = null;
      source.port.onmessage = null;
      source.port.postMessage({close:true});
      source.port.close();
    } else source.onaudioprocess = null;
    source.disconnect();
    source = engine = null;
  }

  function closeGraph() {
    stopSource();
    if (!context) return;
    context.onstatechange = null;
    analyser?.disconnect();
    master?.disconnect();
    if (context.state !== 'closed') context.close().catch(() => {});
    context = analyser = master = null;
  }

  function hold() {
    clearTimeout(startupTimer);
    if (active) elapsed += context.currentTime - since;
    active = loading = false;
    tracking();
    volume();
    mediaState('paused');
    publish({playing:false, loading:false, resumeRequired:!!preview, resumeSuggested:!!preview?.resume,
      seconds:seconds(), meters:silence()});
  }

  function pauseRadio() {
    ++attempt;
    wanted = false;
    hold();
    clearTimeout(suspendTimer);
    // Let the master fade complete before suspending the sample clock.
    suspendTimer = setTimeout(() => {
      if (context && !wanted) context.suspend().catch(() => {});
    }, 180);
  }

  function pause() {
    // A sleep timer or Stop cancels the invitation to resume, but doesn't
    // release the hold on automatic playback.
    if (preview) {
      preview.stop?.();
      preview.resume = false;
    }
    pauseRadio();
  }

  function failed() {
    if (disposed) return;
    wanted = false;
    hold();
    closeGraph();
    publish({analyser:null, sampleRate:0, error:'Audio didn’t start. Press Play to try again.'});
  }

  function ready() {
    if (!wanted || active || !source || context.state !== 'running') return;
    clearTimeout(startupTimer);
    loading = false;
    active = true;
    tracking();
    since = context.currentTime;
    volume();
    mediaState('playing');
    publish({playing:true, loading:false, error:null, analyser, sampleRate:context.sampleRate});
  }

  function compatibility(ctx) {
    if (ctx !== context) return;
    stopSource();
    engine = createMusic(ctx.sampleRate, weather, seed);
    engine.setLevels(mixer.levels);
    engine.setSolo(requestedSolo);
    engine.setTracking(wanted && !mixer.muted && !document.hidden);
    source = ctx.createScriptProcessor(2048, 0, 2);
    let frames = 0;
    source.onaudioprocess = ({outputBuffer}) => {
      const left = outputBuffer.getChannelData(0), right = outputBuffer.getChannelData(1);
      for (let i=0; i<left.length; i+=128)
        engine.render(left.subarray(i,i+128),right.subarray(i,i+128));
      frames -= left.length;
      if (frames <= 0) {
        frames = ctx.sampleRate / 12;
        onMeters(engine.meters());
      }
    };
    source.connect(analyser);
    ready();
  }

  async function install(ctx) {
    if (ctx.audioWorklet && window.AudioWorkletNode) {
      try {
        // Vite emits this as a standalone, same-origin module. No eval,
        // data URL permission, or reliance on minified function names.
        await ctx.audioWorklet.addModule(new URL('./music.js', import.meta.url).href);
        if (ctx !== context) return;
        source = new AudioWorkletNode(ctx, 'pangea-music', {
          numberOfInputs:0, numberOfOutputs:1, outputChannelCount:[2],
          processorOptions:{weather, seed, levels:mixer.levels,solo:requestedSolo,
            visible:!document.hidden,tracking:wanted && !mixer.muted},
        });
        source.port.onmessage = ({data}) => onMeters(data);
        source.onprocessorerror = () => {
          try { compatibility(ctx); } catch { failed(); }
        };
        source.connect(analyser);
        ready();
        return;
      } catch { /* Compatibility path for older webviews and restricted origins. */ }
    }
    compatibility(ctx);
  }

  function recover() {
    if (!wanted || document.hidden || !context) return;
    if (context.state === 'running') ready();
    else context.resume().then(ready).catch(() => {});
  }

  function changed() {
    if (!context) return;
    if (context.state === 'closed') return failed();
    if (!wanted) return;
    if (context.state === 'running') return ready();
    // Includes the WebKit 'interrupted' state after calls or route changes.
    if (active) hold();
    if (!loading) recover();
  }

  function open() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (navigator.audioSession && oldAudioType === undefined) {
      try {
        oldAudioType = navigator.audioSession.type;
        navigator.audioSession.type = 'playback';
      } catch {}
    }
    context = new Audio();
    context.onstatechange = changed;
    analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = .79;
    master = context.createGain();
    master.gain.value = 0;
    analyser.connect(master);
    master.connect(context.destination);
  }

  function play() {
    if (disposed || active || loading || preview) return;
    const id = ++attempt;
    clearTimeout(suspendTimer);
    wanted = loading = true;
    publish({loading:true, resumeRequired:false, resumeSuggested:false, error:null});
    const reject = () => { if (id === attempt && loading) failed(); };
    startupTimer = setTimeout(reject, 9000);
    try {
      const fresh = !context;
      if (fresh) open();
      // All activation calls stay inside the original tap, before any await.
      context.resume().then(ready).catch(reject);
      const unlock = context.createBufferSource();
      unlock.buffer = context.createBuffer(1, 1, context.sampleRate);
      unlock.connect(master);
      unlock.onended = () => unlock.disconnect();
      unlock.start();
      if (fresh) {
        const ctx = context;
        install(ctx).catch(() => { if (context === ctx) failed(); });
      }
      metadata();
      ready();
    } catch { reject(); }
  }

  function playStation() {
    preview?.stop?.();
    preview = null;
    play();
  }

  function visibility() {
    tracking();
    recover();
  }
  function pageHide(e) { if (!e.persisted) dispose(); }
  function dispose() {
    if (disposed) return;
    ++attempt;
    disposed = true;
    wanted = active = loading = false;
    clearTimeout(startupTimer);
    clearTimeout(suspendTimer);
    document.removeEventListener('visibilitychange',visibility);
    window.removeEventListener('pageshow',recover);
    window.removeEventListener('focus',recover);
    window.removeEventListener('pagehide',pageHide);
    closeGraph();
    mediaState('none');
    if (oldAudioType !== undefined) try { navigator.audioSession.type = oldAudioType; } catch {}
    if (session) {
      for (const key of ['play','pause','stop']) try { session.setActionHandler(key,null); } catch {}
      try { session.metadata = null; } catch {}
    }
  }
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('pageshow',recover);
  window.addEventListener('focus',recover);
  window.addEventListener('pagehide',pageHide);
  session = navigator.mediaSession;
  if (session) {
    for (const [key,fn] of Object.entries({play,pause,stop:pause}))
      try { session.setActionHandler(key,fn); } catch {}
  }

  return {
    toggle() {
      if (loading || active) return pause();
      playStation();
    },
    pauseForExample(stop) {
      preview = {stop, resume:wanted || !!preview?.resume};
      pauseRadio();
    },
    play, playStation, pause,
    setWeather(next) {
      const fields = ['day','temp','rain','wind','cloud','code','humidity','snow','interval','style','city','lat','lon','status','hour','showers','arrangement','presetName'];
      if (weather && fields.every(key => weather[key] === next[key])) return;
      weather = next;
      source?.port?.postMessage({weather});
      engine?.setWeather(weather);
      if (context) metadata();
    },
    mix(next) {
      const muteChanged=mixer?.muted!==next.muted;
      if (mixer?.levels !== next.levels) {
        source?.port?.postMessage({levels:next.levels});
        engine?.setLevels(next.levels);
        const current=eventRef.current;
        eventRef.current={...current, events:current.events.filter(e=>next.levels[e.layer]>0)};
      }
      mixer = next;
      if (muteChanged) tracking();
      volume();
    },
    setSolo(layer) {
      if (layer!==null && layer!==2 && layer!==3) return;
      if (layer===requestedSolo) return;
      requestedSolo=layer;
      source?.port?.postMessage({solo:layer});
      engine?.setSolo(layer);
      // Reflect the tap immediately even on a suspended context. The next
      // engine snapshot confirms the exact musical boundary.
      const pendingSolo=layer===2 && lastBar%6>=4 ? 2 : null;
      publish({solo:pendingSolo===null ? layer : null,pendingSolo});
    },
    dispose,
  };
}

export function useRadio(weather, loadingBank = false) {
  const player = useRef(null);
  const eventRef = useRef({time:0,stamp:0,beats:[],events:[]});
  const [mixer, setMixer] = useState(preferences);
  const [state, setState] = useState(() => ({
    playing:false, loading:false, resumeRequired:false, resumeSuggested:false, error:null, seconds:0, analyser:null, sampleRate:0,
    meters:silence(), bpm:weatherScore(weather).bpm, chord:'—',
    bar:-1,tick:0,part:0,arrangementId:null,solo:null,pendingSolo:null,
  }));

  useEffect(() => {
    const deck = transport(update => setState(previous => ({...previous,...update})),eventRef);
    player.current = deck;
    return () => { player.current = null; deck.dispose(); };
  }, []);
  useEffect(() => {
    const tune = () => player.current?.setWeather(weather);
    // A station with a pending reading or instrument would briefly play
    // standby and restart its opening. Keep the current phrase through short
    // loads. Startup, offline readings and failed imports still play now.
    if (!state.playing || (!loadingBank && weather.status !== 'loading')) {
      tune();
      return;
    }
    const fallback = setTimeout(tune, 1200);
    return () => clearTimeout(fallback);
  }, [weather, loadingBank, state.playing]);
  useEffect(() => { player.current?.mix(mixer); }, [mixer]);
  useEffect(() => {
    try { localStorage.setItem(savedMix, JSON.stringify(mixer)); } catch {}
  }, [mixer]);

  const play = useCallback(() => player.current?.play(), []);
  const playStation = useCallback(() => player.current?.playStation(), []);
  const pause = useCallback(() => player.current?.pause(), []);
  const pauseForExample = useCallback(stop => player.current?.pauseForExample(stop), []);
  const setSolo = useCallback(layer => player.current?.setSolo(layer), []);
  const toggle = useCallback(() => player.current?.toggle(), []);
  const toggleMute = useCallback(() => setMixer(m => ({...m, muted:!m.muted})), []);
  const setVolume = useCallback((value, startValue) => {
    if (!Number.isFinite(value)) return;
    setMixer(m => ({...m, volume:rememberedGain(clamp(value),startValue,m.volume), muted:value<=0}));
  }, []);
  const setLevel = useCallback((index, value, startValue) => {
    if (!Number.isInteger(index) || index<0 || index>=7 || !Number.isFinite(value)) return;
    setMixer(m => {
      const levels = m.levels.slice(), previous = m.previous.slice();
      levels[index] = clamp(value);
      previous[index] = rememberedGain(levels[index],startValue,previous[index]);
      return {...m, levels, previous};
    });
  }, []);
  const toggleLayer = useCallback(index => {
    if (!Number.isInteger(index) || index<0 || index>=7) return;
    setMixer(m => {
      const levels = m.levels.slice();
      levels[index] = levels[index] ? 0 : m.previous[index];
      return {...m,levels};
    });
  }, []);
  const resetLevels = useCallback(() => setMixer(m => ({...m,levels:unity(),previous:unity()})), []);
  return {
    ...state, ...mixer, eventRef, setSolo, toggle, play, playStation, pause, pauseForExample, toggleMute, setVolume, setLevel, toggleLayer, resetLevels,
    bpm:state.playing ? state.bpm : weatherScore(weather).bpm,
  };
}
