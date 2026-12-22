import { useEffect, useRef, useState } from 'react';
import { asCcy, PERIODS, type Ccy, type View } from '../../../shared/view.ts';
import { api } from './api.ts';

export const SHOWS = ['ret', 'real'] as const;
// What the investments page shows: the move over a day, a week or since purchase, or how much is held. A tap moves on.
export const FIGURES = ['d', 'w', 'all', 'qty'] as const;

const PREFS = {
  lang: { options: ['en', 'tr'], fallback: 'en' },
  period: { options: PERIODS, fallback: 'all' },
  show: { options: SHOWS, fallback: 'ret' },
  figure: { options: FIGURES, fallback: 'd' },
  theme: { options: ['system', 'light', 'dark'], fallback: 'system' },
} as const;

type Key = keyof typeof PREFS;
export type Prefs = { [K in Key]: (typeof PREFS)[K]['options'][number] };
export type Show = Prefs['show'];
export type Figure = Prefs['figure'];
export type Theme = Prefs['theme'];
type Source = (key: Key) => string | null | undefined;

export const storage = {
  get: (key: string) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch {}
  },
};

export function pick(...sources: Source[]): Prefs {
  const choose = (key: Key) => {
    const options: readonly string[] = PREFS[key].options;
    return sources.map((source) => source(key)).find((v) => v && options.includes(v)) ?? PREFS[key].fallback;
  };
  return Object.fromEntries((Object.keys(PREFS) as Key[]).map((key) => [key, choose(key)])) as Prefs;
}

function useDarkClass(theme: Theme) {
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && media.matches);
      document.documentElement.classList.toggle('dark', dark);
      // The browser's own bar follows the page, not the device, once a theme is chosen here.
      document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute('content', dark ? '#0a0a0a' : '#ffffff'));
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
}

export function usePrefs(view: View | null) {
  const [address] = useState(() => new URLSearchParams(location.search));
  const [prefs, setPrefs] = useState(() => pick((key) => address.get(key), storage.get));
  // The view decides which currencies exist; a choice it doesn't offer falls back to home.
  const [chosen, setCcy] = useState<Ccy | null>(asCcy(address.get('ccy') ?? storage.get('ccy')) ?? null);
  const set = <K extends Key>(key: K, value: Prefs[K]) => setPrefs((p) => ({ ...p, [key]: value }));
  useDarkClass(prefs.theme);

  // Choices follow the owner between devices. This browser's copy shows them at once, then the server's wins once it
  // answers, unless the address asks for something.
  const synced = useRef(false);
  const sent = useRef<Record<string, string>>({});
  useEffect(() => {
    const now: Record<string, string> = { ...prefs, ...(chosen ? { ccy: chosen } : {}) };
    Object.entries(now).forEach(([key, value]) => storage.set(key, value));
    // Only what changed, or one device's language change would also overwrite another's period.
    const changed = Object.fromEntries(Object.entries(now).filter(([k, v]) => sent.current[k] !== v));
    sent.current = now;
    if (synced.current && Object.keys(changed).length > 0) {
      void api.setUi(changed).catch(() => {});
    }
  }, [prefs, chosen]);

  useEffect(() => {
    if (!view || view.sample || synced.current) {
      return;
    }
    const free = (key: string) => (address.has(key) ? undefined : view.ui[key]);
    setPrefs((p) => pick(free, (key) => p[key]));
    const ccy = asCcy(free('ccy'));
    if (ccy) {
      setCcy(ccy);
    }
    synced.current = true;
  }, [view]);

  return { ...prefs, chosen, set, setCcy };
}
