import { useEffect, useRef, useState } from 'react';
import { PERIODS, type Ccy, type View } from '../../../shared/view.ts';
import { api } from './api.ts';

export const SHOWS = ['ret', 'real'] as const;

const PREFS = {
  lang: { options: ['en', 'tr'], fallback: 'en' },
  period: { options: PERIODS, fallback: 'all' },
  show: { options: SHOWS, fallback: 'ret' },
  theme: { options: ['system', 'light', 'dark'], fallback: 'system' },
} as const;

type Key = keyof typeof PREFS;
export type Prefs = { [K in Key]: (typeof PREFS)[K]['options'][number] };
export type Show = Prefs['show'];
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

// Each choice comes from the first source that holds one of its options.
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
    const apply = () => document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && media.matches));
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
}

export function usePrefs(view: View | null) {
  const [address] = useState(() => new URLSearchParams(location.search));
  const [prefs, setPrefs] = useState(() => pick((key) => address.get(key), storage.get));
  // The view decides which currencies exist; a choice it doesn't offer falls back to home.
  const [chosen, setCcy] = useState<Ccy | null>(address.get('ccy') ?? storage.get('ccy'));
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
    if (free('ccy')) {
      setCcy(free('ccy')!);
    }
    synced.current = true;
  }, [view]);

  return { ...prefs, chosen, set, setCcy };
}
