import { useEffect, useState } from 'react';
import type { View } from '../../../shared/view.ts';
import { sampleView } from './sample.ts';

const EVERY = 60_000;
const forceSample = new URLSearchParams(location.search).has('sample');

// The server's view, refetched every minute with its ETag so an unchanged view costs a 304. With no server, or
// with ?sample in the address, the screen shows the made-up portfolio instead.
export function useView() {
  const [view, setView] = useState<View | null>(forceSample ? sampleView() : null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (forceSample) {
      const id = setInterval(() => setNow(Date.now()), EVERY);
      return () => clearInterval(id);
    }
    let etag = '';
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      let wait = EVERY;
      try {
        const res = await fetch('/api/v1/view', { headers: etag ? { 'If-None-Match': etag } : {} });
        if (res.ok) {
          etag = res.headers.get('ETag') ?? '';
          setView((await res.json()) as View);
        } else if (res.status === 503) {
          // Right after a restart the first prices are still loading.
          wait = 5_000;
        } else if (res.status !== 304) {
          throw new Error(`View answered ${res.status}`);
        }
      } catch {
        setView((v) => (v && !v.sample ? v : sampleView()));
      }
      setNow(Date.now());
      timer = setTimeout(load, wait);
    };
    void load();
    return () => clearTimeout(timer);
  }, []);

  return { view, now };
}
