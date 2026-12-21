import {useCallback, useEffect, useRef, useState} from 'react';
import {placeKey} from './discovery.js';
import {canonical, pinned, pinsKey, readPins} from './stations.js';
import {putPref} from './storage.js';
import {cleanPlace} from './weather.js';

// Keep only unsaved edits in memory so a recovery cannot resurrect another
// tab's removals or drop its new pins. A null entry requests an unpin.
function applyEdits(pins, edits) {
  const next = new Map(pins.map(place => [placeKey(place), place]));
  for (const [key, place] of edits) {
    if (!place) next.delete(key);
    else if (!next.has(key)) next.set(key, place);
  }
  return [...next.values()];
}

export function usePins() {
  const [pins, setPins] = useState(readPins);
  const [canSave, setCanSave] = useState(true);
  const edits = useRef(new Map());

  useEffect(() => {
    function sync(event) {
      if (event && event.key !== null && event.key !== 'pangea.' + pinsKey) return;
      // A queued event can be older than our own most recent write.
      const latest = readPins(null);
      if (!latest || (event?.storageArea && event.storageArea !== localStorage)) return;
      setPins(applyEdits(latest, edits.current));
    }
    const restore = () => sync();
    window.addEventListener('storage', sync);
    window.addEventListener('pageshow', restore);
    sync();
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('pageshow', restore);
    };
  }, []);

  const togglePin = useCallback(item => {
    const place = cleanPlace(item);
    if (!place) return;
    // Use the action shown on the button, even if another tab just did it too.
    edits.current.set(placeKey(place), pinned(pins, place) ? null : canonical(place));
    function save() {
      if (!edits.current.size) return;
      const latest = readPins(null);
      const next = applyEdits(latest ?? pins, edits.current);
      const saved = latest !== null && putPref(pinsKey, JSON.stringify(next));
      if (saved) edits.current.clear();
      setCanSave(saved);
      setPins(next);
    }
    // Serialize simultaneous read/modify/write operations across tabs when
    // possible. Show the new star immediately while waiting for the lock.
    try {
      if (window.navigator?.locks) {
        setPins(applyEdits(pins, edits.current));
        window.navigator.locks.request('pangea.' + pinsKey, save).catch(save);
        return;
      }
    } catch { /* Storage and locking can be restricted independently. */ }
    save();
  }, [pins]);

  return {pins, togglePin, canSave};
}
