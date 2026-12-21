import { useCallback, useEffect, useState } from 'react';
import { findPlaces } from './weather.js';

// Both search fields keep the listener's query during a connection drop.
export function useCitySearch(term, delay = 350) {
  const query = term.trim().length >= 2 ? term.trim() : '';
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setResult(null);
    setAttempt(n => n + 1);
  }, []);

  useEffect(() => {
    setResult(null);
    if (!query) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      // A reconnect can arrive before an offline request has rejected.
      window.addEventListener('online', retry);
      try {
        const found = await findPlaces(query, controller.signal);
        if (controller.signal.aborted) return;
        window.removeEventListener('online', retry);
        setResult({ query, found });
      } catch {
        if (!controller.signal.aborted) setResult({ query, failed: true });
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
      window.removeEventListener('online', retry);
    };
  }, [query, delay, attempt, retry]);

  const current = result?.query === query ? result : null;
  return { found: current?.found, pending: !!query && !current, failed: !!current?.failed, retry };
}
