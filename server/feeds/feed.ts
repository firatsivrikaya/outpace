import type { SourceRow, MarketDb } from '../db.ts';
import { addDays, type Day } from '../domain.ts';
import type { Freshness } from '../../shared/view.ts';

// One item failing mustn't cost the others their prices, and the source still shows the problem afterwards.
export function keepGoing() {
  let failure: unknown;
  return {
    attempt: <T>(work: Promise<T>) =>
      work.catch((e: unknown) => {
        failure = e;
        return null;
      }),
    rethrow() {
      if (failure) {
        throw failure;
      }
    },
  };
}

const shown = (raw: unknown) => JSON.stringify(raw)?.slice(0, 80) ?? String(raw);

export function asObject(raw: unknown, what: string) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error(`${what} is not an object: ${shown(raw)}`);
  }
  return raw as Record<string, unknown>;
}

export function asList(raw: unknown, what: string): unknown[] {
  if (!Array.isArray(raw)) {
    throw new Error(`${what} is not a list: ${shown(raw)}`);
  }
  return raw;
}

export function asText(raw: unknown, what: string) {
  if (typeof raw !== 'string') {
    throw new Error(`${what} is not text: ${shown(raw)}`);
  }
  return raw;
}

export function asNumber(raw: unknown, what: string) {
  const n = typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : NaN;
  if (!Number.isFinite(n)) {
    throw new Error(`${what} is not a number: ${shown(raw)}`);
  }
  return n;
}

export function asPositive(raw: unknown, what: string) {
  const n = asNumber(raw, what);
  if (n <= 0) {
    throw new Error(`${what} is not above zero: ${shown(raw)}`);
  }
  return n;
}

// What the report about to be built will look up.
export interface Need {
  today: Day;
  days: Day[];
  funds: string[];
  stocks: string[];
  bist: string[];
  crypto: string[];
}

interface Pull {
  store: MarketDb;
  fetch: typeof fetch;
  need: Need;
}

export interface Feed {
  id: string;
  names: { en: string; tr: string };
  // How long a good fetch counts as current.
  ttl: number;
  // How many days the newest point may trail today while the source is still up to date: TEFAS prices after
  // the close, TCMB skips holidays, CPI lands early in the next month.
  lag: number;
  // True when the report needs points this feed hasn't stored yet, whatever the ttl says.
  wants?(p: Pull): boolean;
  // Fetches and stores points, and returns the newest day the source has published.
  pull(p: Pull): Promise<Day | null>;
}

// Points before the oldest day anyone needs, so that day has a price to look back on.
const MARGIN = 10;

export const earliest = (need: Need) => need.days.reduce((min, d) => (d < min ? d : min), need.today);
export const pullStart = (need: Need) => addDays(earliest(need), -MARGIN);

export function startsAfter(store: MarketDb, id: string, day: Day) {
  const first = store.points(id)[0]?.day;
  return first === undefined || first > day;
}

// Prices that move during the day are fetched this often, about as fast as the page asks for them.
export const LIVE_TTL = 15_000;

const RETRY_AFTER = 60_000;
// The shortest silence that counts as behind. A pass waits for its slowest source, so a feed fetched every few
// seconds can go this long without one and still be fine.
const QUIET = 5 * 60_000;
// How many days past its usual lag a working source can be before it counts as behind: long holidays fit inside this.
const OVERDUE = 10;
export const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

export async function fetchOk(fetchFn: typeof fetch, url: string, init: RequestInit = {}) {
  const res = await fetchFn(url, { ...init, headers: { 'User-Agent': UA, ...init.headers }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) {
    throw new Error(`${url} answered ${res.status}`);
  }
  return res;
}

export async function refresh(feed: Feed, p: Pull, now: number) {
  const row = p.store.source(feed.id);
  const wait = row.error ? RETRY_AFTER : feed.ttl;
  // Missing points cut a good fetch's wait short, never a failure's: a source that is down is missing points too.
  if (row.attemptedAt !== null && now - row.attemptedAt < wait && (row.error || !feed.wants?.(p))) {
    return;
  }
  try {
    p.store.recordSource(feed.id, now, { asOf: await feed.pull(p) });
  } catch (e) {
    p.store.recordSource(feed.id, now, { error: e instanceof Error ? e.message : String(e) });
  }
}

export function stateOf(feed: Feed, row: SourceRow, now: number, today: Day) {
  const state: Freshness =
    row.error !== null || row.fetchedAt === null
      ? 'failed'
      : now - row.fetchedAt > Math.max(3 * feed.ttl, QUIET)
        ? 'stale'
        : row.asOf !== null && row.asOf < addDays(today, -feed.lag - OVERDUE)
          ? 'stale'
          : row.asOf === null || row.asOf < addDays(today, -feed.lag)
            ? 'pending'
            : 'live';
  return {
    id: feed.id,
    names: feed.names,
    state,
    asOf: row.asOf,
    fetchedAt: row.fetchedAt === null ? null : new Date(row.fetchedAt).toISOString(),
    error: row.error,
  };
}
