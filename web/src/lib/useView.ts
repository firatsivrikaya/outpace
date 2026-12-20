import { useCallback, useEffect, useRef, useState } from 'react';
import { VIEW_VERSION, type View } from '../../../shared/view.ts';

const EVERY = 15_000;
const RETRY = 5_000;
const sample = new URLSearchParams(location.search).get('sample');
export const forceSample = sample !== null;

// The server's view, refetched every 15 seconds while the page is in view, with its ETag so an unchanged view costs
// a 304. A hidden page stops asking, and asks at once when it's shown again. The made-up portfolio
// only shows with ?sample in the address: when the server is down the screen says so.
export function useView() {
  const [view, setView] = useState<View | null>(null);
  const [down, setDown] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const etag = useRef('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback(async () => {
    clearTimeout(timer.current);
    let wait = EVERY;
    try {
      const res = await fetch('/api/v1/view', { headers: etag.current ? { 'If-None-Match': etag.current } : {} });
      if (res.ok) {
        etag.current = res.headers.get('ETag') ?? '';
        const fresh = (await res.json()) as View;
        const saved = res.headers.get('X-Saved-At');
        if (fresh.version !== VIEW_VERSION) {
          timer.current = setTimeout(load, RETRY);
          return;
        }
        setView(fresh);
        setSavedAt(saved ? Number(saved) : null);
        wait = saved ? RETRY : EVERY;
      } else if (res.status === 503) {
        // Prices for a new ledger are still arriving.
        wait = RETRY;
      } else if (res.status === 304) {
        setSavedAt(null);
      } else {
        throw new Error(`View answered ${res.status}`);
      }
      setDown(false);
    } catch {
      setDown(true);
      wait = RETRY;
    }
    setNow(Date.now());
    if (!document.hidden) {
      timer.current = setTimeout(load, wait);
    }
  }, []);

  useEffect(() => {
    if (forceSample) {
      // Loaded only here, so the real app doesn't carry the sample or the server code that builds it.
      void import('./sample.ts').then(({ sampleView }) => setView(sampleView(Date.now(), sample === 'behind')));
      const id = setInterval(() => setNow(Date.now()), EVERY);
      return () => clearInterval(id);
    }
    void load();
    const shown = () => {
      if (!document.hidden) {
        void load();
      }
    };
    document.addEventListener('visibilitychange', shown);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', shown);
    };
  }, [load]);

  return { view, down, savedAt, now, reload: forceSample ? () => {} : load };
}
