import { createMusic, weatherScore } from './music.js';

const idle = { layer:null, loading:false, error:null, duration:0 };
const level = n => Number.isFinite(n) ? Math.max(0, Math.min(n,1)) : 0;
const fade = .055;

// Render only the opening two bars. A fresh synth starts on a city phrase,
// with no other voices or pre-existing echoes leaking through the solo.
async function phrase(ctx, weather, {layer,duration}, cancelled) {
  const rate = Math.min(ctx.sampleRate, 48000);
  const buffer = ctx.createBuffer(2, Math.round(rate * duration), rate);
  const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
  const engine = createMusic(rate, weather, 1971);
  const levels = Array(7).fill(0);
  levels[layer] = 1;
  engine.setLevels(levels);
  engine.setTracking(false);

  // Leave time for clicks, scrolling and cancellation even on older phones.
  let until = performance.now() + 6;
  for (let i=0; i<left.length; i+=128) {
    engine.render(left.subarray(i,i+128), right.subarray(i,i+128));
    if (performance.now() >= until) {
      if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
      else await new Promise(resolve => setTimeout(resolve,0));
      if (cancelled()) return null;
      until = performance.now() + 6;
    }
  }
  // The synth already fades in. Let the second bar taper naturally.
  const tail = Math.round(rate * .16);
  for (let i=0; i<tail; i++) {
    const index = left.length - 1 - i;
    left[index] *= i / tail;
    right[index] *= i / tail;
  }
  return buffer;
}

// This short-lived deck never owns the radio's graph, clock or mixer.
export function createExamples(report) {
  let ctx, master, current, sources = 0, disposed = false;

  function progress() {
    return current?.source ? level((ctx.currentTime-current.start)/current.duration) : 0;
  }

  function suspendIdle() {
    if (ctx && !disposed && !current && !sources) ctx.suspend().catch(()=>{});
  }

  function setVolume(value) {
    if (current) current.volume = level(value);
    if (master && !disposed) {
      const volume = level(value);
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      if (!volume) master.gain.setValueAtTime(0,now);
      else master.gain.setTargetAtTime(volume,now,.015);
    }
  }

  function cancel() {
    const job = current;
    if (!job) return;
    current = null;
    clearTimeout(job.timeout);
    if (job.source) {
      const now = ctx.currentTime;
      job.trim.gain.setValueAtTime(1,now);
      job.trim.gain.linearRampToValueAtTime(0,now+fade);
      job.source.stop(now+fade);
    }
  }

  function stop() {
    if (!current) return;
    cancel();
    suspendIdle();
    report(idle);
  }

  async function play(layer, weather, volume) {
    if (disposed || (layer!==2 && layer!==3)) return;
    cancel();
    const duration = 480 / weatherScore(weather).bpm;
    const job = current = {layer,duration,volume:level(volume)};
    const cancelled = () => job !== current;
    const fail = () => {
      if (cancelled()) return;
      cancel();
      suspendIdle();
      report({...idle, error:'The clip didn’t play. Try again.'});
    };
    report({layer,duration,loading:true,error:null});
    job.timeout = setTimeout(fail,9000);
    try {
      if (!ctx || ctx.state==='closed') {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        master = ctx.createGain();
        master.gain.value = 0;
        master.connect(ctx.destination);
      }
      if (!job.volume) setVolume(0);
      // Resume on the gesture, then use the audio clock to give the radio
      // time to fade while the requested phrase is being synthesized.
      const earliest = ctx.currentTime + .15;
      await ctx.resume();
      if (cancelled()) return;
      const buffer = await phrase(ctx,weather,job,cancelled);
      if (cancelled()) return;
      const source = ctx.createBufferSource();
      const trim = ctx.createGain();
      source.buffer = buffer;
      source.connect(trim);
      trim.connect(master);
      source.onended = () => {
        source.disconnect();
        trim.disconnect();
        sources--;
        if (!cancelled()) {
          current = null;
          report(idle);
        }
        suspendIdle();
      };
      setVolume(job.volume);
      const start = Math.max(earliest,ctx.currentTime);
      source.start(start);
      sources++;
      Object.assign(job,{source,trim,start});
      clearTimeout(job.timeout);
      report({layer,duration,loading:false,error:null});
    } catch { fail(); }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancel();
    if (ctx) setTimeout(()=>ctx.close().catch(()=>{}), Math.ceil(fade*1000)+20);
  }
  return { play, stop, dispose, setVolume, progress };
}
