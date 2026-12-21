import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@iconify/react';
import glyphs from './icons.json';
import { cities } from './weather.js';
import { useCitySearch } from './useCitySearch.js';
import { layers, elapsed } from './tuner.js';
import './controls.css';

export function Glyph({ name, size = 18 }) {
  return <Icon icon={glyphs[name]} width={size} height={size} aria-hidden="true" />;
}

export function Frame({ name, children, extra, type = '', className = '', ...props }) {
  return <section className={['frame', type, className].filter(Boolean).join(' ')} {...props}>
    <header className="titlebar"><h2>{name}</h2>{extra}</header>
    <div className="inside">{children}</div>
  </section>;
}

export function WindowKey({ name, icon, handle, children }) {
  return <button type="button" className="raised key" title={name} aria-label={name} onClick={handle}>
    <Glyph name={icon} size={18} />{children}
  </button>;
}

export function Dialog({ title, close, children, wide }) {
  const ref = useRef(null);
  const backdrop = useRef(false);
  useLayoutEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog.showModal();
    const search = dialog.querySelector('input[type=search]');
    const viewport = search && window.visualViewport;
    // Some mobile browsers resize only the visual viewport for a keyboard.
    function fit() {
      const keyboard = viewport.scale === 1 && viewport.height < window.innerHeight - 60;
      dialog.style.setProperty('--pa-view', keyboard ? viewport.height + 'px' : '100dvh');
      dialog.style.setProperty('--pa-top', keyboard ? viewport.offsetTop + 'px' : '0px');
    }
    if (viewport) {
      fit();
      viewport.addEventListener('resize', fit);
      viewport.addEventListener('scroll', fit);
    }
    // Avoid raising a software keyboard over the quick picks on first open.
    if (window.matchMedia('(pointer: fine)').matches) {
      search?.focus({ preventScroll: true });
    }
    return () => {
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      dialog.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  function dismiss(event) {
    event.preventDefault();
    event.stopPropagation();
    close();
  }

  return <dialog ref={ref} className={'pa-dialog' + (wide ? ' pa-wide' : '')}
    aria-label={title} onCancel={dismiss}
    onKeyDown={event => {
      if (event.key === 'Escape' && !event.nativeEvent.isComposing) dismiss(event);
    }}
    onPointerDown={event => { backdrop.current = event.target === ref.current; }}
    onClick={event => {
      if (backdrop.current && event.target === ref.current) close();
    }}>
    <Frame name={title} type="pa-window"
      extra={<WindowKey name="Close dialog" icon="close" handle={close}>Close</WindowKey>}>
      {children}
    </Frame>
  </dialog>;
}

export function Fader({ label, value, change }) {
  const percent = Math.round(value * 100);
  const start = useRef();
  const touch = useRef(null);
  const begin = () => { start.current ??= value; };
  const end = () => { start.current = undefined; touch.current = null; };

  // Native ranges can jump on touch-down, before the browser starts scrolling.
  // Only commit a tap on release, or follow a confirmed horizontal drag.
  function press(e) {
    if (!e.isPrimary) return;
    begin();
    if (e.pointerType === 'mouse') return;
    e.preventDefault();
    const track = e.currentTarget;
    track.setPointerCapture(e.pointerId);
    const { left, width } = track.getBoundingClientRect();
    const travel = width - 18; // The thumb is 18px wide, including its border.
    const center = left + 9 + travel * percent / 100;
    const offset = Math.abs(e.clientX - center) <= 9 ? e.clientX - center : 0;
    touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY,
      origin: left + 9 + offset, travel, axis: null };
  }
  function move(e, release) {
    const t = touch.current;
    if (!t || t.id !== e.pointerId) return;
    const dx = Math.abs(e.clientX - t.x), dy = Math.abs(e.clientY - t.y);
    if (!t.axis && Math.max(dx, dy) >= 8) t.axis = dx > dy ? 'x' : 'y';
    if (t.axis === 'y' || (!t.axis && !release)) return;
    const x = t.axis ? e.clientX : t.x;
    const next = Math.max(0, Math.min(100, Math.round(100 * (x - t.origin) / t.travel)));
    if (next !== percent) change(next / 100, start.current);
  }
  function finish(e) {
    if (e.isPrimary) end();
  }
  return <span className="pa-fader" style={{ '--pa-percent': percent + '%' }}>
    <input type="range" aria-label={label} aria-valuetext={percent + '%'}
      min="0" max="100" step="1" value={percent}
      onPointerDown={press} onPointerMove={e => move(e, false)}
      onPointerUp={e => { move(e, true); finish(e); }}
      onPointerCancel={finish} onLostPointerCapture={finish}
      onKeyDown={begin} onKeyUp={end} onBlur={end}
      onChange={event => {
        if (!touch.current) change(event.currentTarget.valueAsNumber / 100, start.current);
      }} />
  </span>;
}

export function Mixer({ radio, close }) {
  const enabled = radio.levels.filter(Boolean).length;
  return <Dialog title="Mixer" close={close} wide>
    <div className="pa-mix-summary" role="status">
      {enabled ? enabled + ' of ' + layers.length + ' layers on' : 'All layers muted'}
      {radio.muted && <strong>Radio muted</strong>}
    </div>
    <div className="pa-mix sunken">
      {layers.map((name, i) => {
        const level = radio.levels[i];
        const mute = (level ? 'Mute ' : 'Unmute ') + name;
        const signal = radio.playing && !radio.muted && level ? radio.meters?.[i] || 0 : 0;
        return <div className="pa-strip" key={name} data-layer={i} data-muted={!level}>
          <span className="pa-strip-name">{name}
            <span className="pa-signal" aria-hidden="true">
              <span style={{ transform: 'scaleX(' + Math.min(1, signal) + ')' }} />
            </span>
          </span>
          <Fader label={name} value={level} change={(next, start) => radio.setLevel(i, next, start)} />
          <span className="pa-percent" aria-hidden="true">{Math.round(level * 100)}%</span>
          <button type="button" className="raised" title={mute} aria-label={mute}
            onClick={() => radio.toggleLayer(i)}>
            <Glyph name={level ? 'volume-2' : 'volume-x'} size={21} />
          </button>
        </div>;
      })}
    </div>
    <button type="button" className="raised pa-reset" onClick={radio.resetLevels}>Reset layers</button>
  </Dialog>;
}

export function Timer({ close, left, setTimer }) {
  return <Dialog title="Sleep timer" close={close}>
    {left > 0 && <div className="pa-countdown sunken">
      <Glyph name="alarm-clock" size={22} /> Time left
      <span role="timer" aria-label="Time remaining">{elapsed(left)}</span>
    </div>}
    <p className="pa-delay" id="timer-delay">Pause after</p>
    <div className="pa-durations" role="group" aria-labelledby="timer-delay">{[15, 30, 60].map(n =>
      <button key={n} type="button" className="raised" onClick={() => setTimer(n)}>{n} min</button>
    )}</div>
    {left > 0 && <button type="button" className="raised pa-cancel" onClick={() => setTimer(0)}>Cancel timer</button>}
  </Dialog>;
}

export function regionLabel(place) {
  return [place.region !== place.name && place.region, place.country].filter(Boolean).join(', ');
}

export const searchMessages = {
  failed: 'City search isn’t working.',
  short: 'Type one more letter.',
  pending: 'Searching…',
  empty: 'No matches. Try another spelling.',
};

export function City({ close, select, auto, place }) {
  const [query, setQuery] = useState('');
  const input = useRef(null);
  const list = useRef(null);
  const q = query.trim();
  const searching = q.length >= 2;
  const { found, pending, failed, retry } = useCitySearch(q, 280);
  const places = !searching || failed ? cities : found ?? [];
  const hint = failed ? searchMessages.failed :
    q && !searching ? searchMessages.short : '';

  return <Dialog title="Home city" close={close} wide>
    {place && <p className="pa-home"><strong>{place.name}, {regionLabel(place)}</strong></p>}
    <div className="sunken pa-search">
      <input ref={input} type="search" aria-label="Search cities" placeholder="Search cities"
        autoComplete="off" spellCheck={false} maxLength={120} value={query}
        onChange={event => setQuery(event.target.value)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter' && failed) {
            event.preventDefault();
            retry();
          } else if (event.key === 'ArrowDown' || (event.key === 'Enter' && searching)) {
            event.preventDefault();
            list.current?.querySelector('button')?.focus();
          }
        }} />
      {query && <button type="button" aria-label="Clear city search" onClick={() => {
        setQuery('');
        input.current.focus();
      }}><Glyph name="close" size={20} /></button>}
    </div>
    {hint && <div className="pa-hint">
      <span role="status">{hint}</span>
      {failed && <button type="button" className="raised" onClick={() => {
        retry();
        input.current.focus();
      }}>Retry</button>}
    </div>}
    <div className="pa-results sunken" ref={list} role="group"
      aria-label={!searching || failed ? 'Suggested cities' : 'Search results'}
      onKeyDown={event => {
        const item = event.target;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const next = event.key === 'ArrowDown' ? item.nextElementSibling : item.previousElementSibling || input.current;
          next?.focus();
        }
      }}>
      {!places.length && <div className="pa-empty" role="status">
        <Glyph name="map-pin" size={26} />
        {pending ? searchMessages.pending : searchMessages.empty}
      </div>}
      {places.map((item, i) => <button type="button"
        key={item.name + item.lat + item.lon + i} onClick={() => select(item)}>
        <strong>{item.name}</strong>
        <span>{regionLabel(item)}</span>
      </button>)}
    </div>
    <p className="pa-privacy">If you don’t pick a home city, GeoJS estimates your city from your IP address.</p>
    <button type="button" className="raised pa-auto" onClick={auto}><Glyph name="map-pin" />Use automatic lookup</button>
  </Dialog>;
}

export function useTransportOffscreen() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const controls = document.querySelector('#player .play') || document.getElementById('player');
    if (!controls) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const bounds=controls.getBoundingClientRect();
      const exposed = Math.min(bounds.bottom, window.innerHeight) - Math.max(0, bounds.top);
      setVisible(exposed < Math.min(40, bounds.height));
    };
    // A jump from above to below the entire transport can skip an intersection.
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const observer = new IntersectionObserver(schedule, { threshold: [0, 0.75, 1] });
    observer.observe(controls);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, { passive: true });
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
    };
  }, []);
  return visible;
}

export function CompactPlayer({ radio, place, subtitle, goHome, about }) {
  const active = radio.playing || radio.loading;
  const [pausedHere, setPausedHere] = useState(false);
  const visible = useTransportOffscreen();

  if (about ? radio.resumeRequired || (!active && !pausedHere) : !visible) return null;
  const label = radio.loading ? 'Stop' : radio.playing ? 'Pause' : 'Play';
  const muted = radio.muted || !radio.levels.some(Boolean);
  const status = radio.error ? 'Press Play to retry' : radio.loading ? 'Starting…' :
    (muted ? 'Muted · ' : '') + subtitle;
  function reveal() {
    if (about) {
      location.hash = 'radio';
      return;
    }
    const player = document.getElementById('player');
    player?.focus({ preventScroll: true });
    player?.scrollIntoView({ block: 'start', behavior: 'instant' });
    const button = player?.querySelector('.play');
    if (button && button.getBoundingClientRect().bottom > window.innerHeight - 16)
      button.scrollIntoView({block:'center',behavior:'instant'});
  }

  return <>
    <div className="pa-dock-space" aria-hidden="true" />
    {createPortal(<section className="pa-dock raised" aria-label="Compact player">
      <button type="button" className="raised pa-primary" onClick={() => {
        if (about) setPausedHere(active);
        radio.toggle();
      }}>
        <Glyph name={active ? 'baseline-pause' : 'baseline-play-arrow'} size={22} />{label}
      </button>
      <button type="button" className="pa-return sunken" onClick={reveal}
        aria-label={['Back to player', place, status].join(' · ')}>
        <span><strong>{place}</strong><span>{status}</span></span>
        <Glyph name="chevron-down" size={22} />
      </button>
      {goHome && <button type="button" className="raised pa-dock-home" title="Return to home city" aria-label="Return to home city" onClick={goHome}>
        <Glyph name="home" size={22} />
      </button>}
    </section>, document.body)}
  </>;
}
