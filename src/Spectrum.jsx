import { useLayoutEffect, useRef } from 'react';

// The idle display uses a fixed frame. Live bars are measured from the mix.
const idle = [15, 27, 59, 16, 51, 15, 50, 17, 60, 20, 59, 59, 30, 58, 18, 50, 17, 14, 28, 60, 18, 44, 22, 18, 15];
const edges = [28, 57, 81, 108, 137, 164, 196, 225, 266, 313, 375, 444, 527, 622, 741, 878, 1042, 1242, 1476, 1754, 2087, 2630, 3350, 4200, 6100, 9800];
const count = idle.length;
const clamp = value => Math.min(1, Math.max(0, value));

function meter(node, levels, release) {
  const bins = new Float32Array(node.frequencyBinCount);
  const db = new Float32Array(count);
  const hzPerBin = node.context.sampleRate / node.fftSize;
  const bounds = edges.map(hz => Math.min(bins.length - 1, Math.max(1, Math.round(hz / hzPerBin))));

  return dt => {
    node.getFloatFrequencyData(bins);
    let mean = 0, slope = 0, peak = -120;
    for (let i = 0; i < count; i++) {
      let value = -120;
      const end = Math.max(bounds[i] + 1, bounds[i + 1]);
      for (let j = bounds[i]; j < end; j++) value = Math.max(value, bins[j]);
      db[i] = value;
      mean += value;
      slope += (i - 12) * value;
      peak = Math.max(peak, value);
    }

    // Fit a straight line to the log-spaced dB spectrum. Removing that tilt
    // brings out the quiet overtones against sustained low notes.
    mean /= count;
    slope = Math.max(-3.2, Math.min(0, slope / 1300)); // sum of squared offsets
    const gain = clamp((peak + 94) / 34);
    const attack = 1 - Math.exp(-dt / 0.036);
    const decay = 1 - Math.exp(-dt / release);
    for (let i = 0; i < count; i++) {
      const detail = db[i] - mean - slope * (i - 12);
      const prominence = db[i] - ((db[i - 1] ?? db[i]) + (db[i + 1] ?? db[i])) / 2;
      const strength = 0.59 + 0.41 * Math.tanh(0.16 * detail + 0.125 * prominence);
      const target = gain * clamp((db[i] + 115) / 14) * strength;
      levels[i] += (target - levels[i]) * (target > levels[i] ? attack : decay);
    }
  };
}

export default function Spectrum({ analyser, playing, weather }) {
  const ref = useRef(null);
  const release = weather?.rain > 0 ? 0.16 : 0.22;

  useLayoutEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const levels = Float32Array.from(idle, value => value / 60);
    const measure = playing && analyser ? meter(analyser, levels, release) : null;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const ramps = new Map();
    let frame, timer, last = 0, ratio = 1;

    function paint() {
      const { width, height } = canvas;
      if (!width || !height) return;
      ctx.clearRect(0, 0, width, height);
      const gap = Math.min(Math.round(2 * ratio), Math.floor(width / count * 0.4));
      const pitch = (width + gap) / count;
      for (let i = 0; i < count; i++) {
        const bar = Math.round(height * levels[i]);
        if (!bar) continue;
        const x = Math.round(i * pitch);
        const top = height - bar;
        if (!ramps.has(bar)) {
          const ramp = ctx.createLinearGradient(0, top, 0, height);
          ramp.addColorStop(0, '#ff5036');
          ramp.addColorStop(0.12, '#ff9937');
          ramp.addColorStop(0.23, '#f5df56');
          ramp.addColorStop(0.35, '#9bdc36');
          ramp.addColorStop(0.45, '#2ad147');
          ramp.addColorStop(1, '#2ad147');
          ramps.set(bar, ramp);
        }
        ctx.fillStyle = ramps.get(bar);
        ctx.fillRect(x, top, Math.round((i + 1) * pitch) - gap - x, bar);
      }
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(rect.width * ratio);
      canvas.height = Math.round(rect.height * ratio);
      ramps.clear();
      paint();
    }

    function update(now) {
      if (now - last >= 30 || !last) {
        measure(last ? Math.min(0.5, (now - last) / 1000) : 0.033);
        last = now;
        paint();
      }
      if (motion.matches) timer = setTimeout(() => update(performance.now()), 500);
      else frame = requestAnimationFrame(update);
    }

    function sync() {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      if (measure && !document.hidden) update(performance.now());
    }

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', sync);
    resize();
    sync();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', sync);
      motion.removeEventListener('change', sync);
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [analyser, playing, release]);

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={playing ? 'Live audio spectrum' : 'Audio spectrum paused'}
      style={{ display: 'block', width: '100%', height: '100%' }}
    />
  );
}
