import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseAssetId, parseCcy, parseDay, parseTxn, type Asset, type Day, type Txn } from './domain.ts';
import { expand } from './ledger.ts';
import type { Point } from './series.ts';
import { UNITS } from '../shared/view.ts';

const MARKET_SCHEMA = `
CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY, market TEXT NOT NULL, symbol TEXT NOT NULL, quote TEXT NOT NULL, unit TEXT NOT NULL,
  name_en TEXT NOT NULL, name_tr TEXT NOT NULL, price_series TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS points (
  series TEXT NOT NULL, day TEXT NOT NULL, bid REAL NOT NULL, ask REAL, PRIMARY KEY (series, day)
);
CREATE TABLE IF NOT EXISTS misses (series TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (series, day));
CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY, fetched_at INTEGER, as_of TEXT, attempted_at INTEGER, error TEXT
);
`;

const LEDGER_SCHEMA = `
CREATE TABLE IF NOT EXISTS prefs (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY, body TEXT NOT NULL, supersedes TEXT UNIQUE REFERENCES entries(id), recorded_at INTEGER NOT NULL
);
`;

export interface SourceRow {
  id: string;
  fetchedAt: number | null;
  asOf: Day | null;
  attemptedAt: number | null;
  error: string | null;
}

type Row = Record<string, string | number | null>;

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T {
  if (!(allowed as readonly unknown[]).includes(value)) {
    throw new Error(`Unexpected ${String(value)}, expected one of ${allowed.join(', ')}`);
  }
  return value as T;
}

function open(path: string, schema: string) {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }
  const db = new DatabaseSync(path);
  db.exec(schema);
  return db;
}

// All of it or none. A transaction left open would refuse every later write and every backup.
function inOneGo(db: DatabaseSync, write: () => void) {
  db.exec('BEGIN');
  try {
    write();
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  db.exec('COMMIT');
}

const toAsset = (r: Row): Asset => ({
  id: parseAssetId(String(r.id)),
  market: String(r.market),
  symbol: String(r.symbol),
  quote: parseCcy(String(r.quote)),
  unit: oneOf(r.unit, UNITS),
  names: { en: String(r.name_en), tr: String(r.name_tr) },
  priceSeries: String(r.price_series),
});

export type MarketDb = ReturnType<typeof openMarket>;
export type Ledger = ReturnType<typeof openLedger>;

// The asset catalog, price points and fetch log. Only the scheduler writes to it.
export function openMarket(path: string) {
  const db = open(path, MARKET_SCHEMA);
  const upsertPoint = db.prepare('INSERT OR REPLACE INTO points (series, day, bid, ask) VALUES (?, ?, ?, ?)');
  const strikesThisRun = new Map<string, number>();
  // Every view reads every series, and only putPoints changes one.
  const read = new Map<string, readonly Point[]>();

  return {
    backup: (to: string) => void db.prepare('VACUUM INTO ?').run(to),

    assets(): Asset[] {
      return (db.prepare('SELECT * FROM assets ORDER BY id').all() as Row[]).map(toAsset);
    },

    asset(id: string): Asset | null {
      const r = db.prepare('SELECT * FROM assets WHERE id = ?').get(id) as Row | undefined;
      return r ? toAsset(r) : null;
    },

    putAssets(list: Asset[]) {
      const put = db.prepare('INSERT OR REPLACE INTO assets VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      inOneGo(db, () => {
        for (const a of list) {
          put.run(a.id, a.market, a.symbol, a.quote, a.unit, a.names.en, a.names.tr, a.priceSeries);
        }
      });
    },

    putAsset(a: Asset) {
      db.prepare('INSERT OR REPLACE INTO assets VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
        a.id, a.market, a.symbol, a.quote, a.unit, a.names.en, a.names.tr, a.priceSeries,
      );
    },

    points(series: string): readonly Point[] {
      let points = read.get(series);
      if (!points) {
        points = Object.freeze((db.prepare('SELECT day, bid, ask FROM points WHERE series = ? ORDER BY day').all(series) as Row[]).map((r) => Object.freeze({
          day: parseDay(String(r.day)),
          bid: Number(r.bid),
          ...(r.ask === null ? {} : { ask: Number(r.ask) }),
        })));
        read.set(series, points);
      }
      return points;
    },

    putPoints(series: string, points: readonly Point[]) {
      read.delete(series);
      inOneGo(db, () => {
        for (const p of points) {
          upsertPoint.run(series, p.day, p.bid, p.ask ?? null);
        }
      });
    },

    missed(series: string, day: Day) {
      return db.prepare('SELECT 1 FROM misses WHERE series = ? AND day = ?').get(series, day) !== undefined;
    },

    forgetMiss(series: string, day: Day) {
      db.prepare('DELETE FROM misses WHERE series = ? AND day = ?').run(series, day);
    },

    putMiss(series: string, day: Day) {
      db.prepare('INSERT OR IGNORE INTO misses VALUES (?, ?)').run(series, day);
    },

    strikes: (series: string, day: Day) => strikesThisRun.get(`${series} ${day}`) ?? 0,

    strike(series: string, day: Day) {
      strikesThisRun.set(`${series} ${day}`, this.strikes(series, day) + 1);
    },

    source(id: string): SourceRow {
      const r = db.prepare('SELECT * FROM sources WHERE id = ?').get(id) as Row | undefined;
      return {
        id,
        fetchedAt: r?.fetched_at == null ? null : Number(r.fetched_at),
        asOf: r?.as_of == null ? null : parseDay(String(r.as_of)),
        attemptedAt: r?.attempted_at == null ? null : Number(r.attempted_at),
        error: r?.error == null ? null : String(r.error),
      };
    },

    retrySources() {
      db.prepare('UPDATE sources SET attempted_at = NULL WHERE error IS NOT NULL').run();
    },

    // A failure keeps the last good fetch time and as-of day; only a success moves them.
    recordSource(id: string, at: number, outcome: { asOf: Day | null } | { error: string }) {
      const prev = this.source(id);
      const ok = 'asOf' in outcome;
      db.prepare('INSERT OR REPLACE INTO sources VALUES (?, ?, ?, ?, ?)').run(
        id,
        ok ? at : prev.fetchedAt,
        ok ? (outcome.asOf ?? prev.asOf) : prev.asOf,
        at,
        ok ? null : outcome.error,
      );
    },
  };
}

// One user's entries. Only that user's requests write to it.
export function openLedger(path: string) {
  const db = open(path, LEDGER_SCHEMA);

  return {
    backup: (to: string) => void db.prepare('VACUUM INTO ?').run(to),

    // The entries nothing has superseded yet.
    transactions(): Txn[] {
      const rows = db
        .prepare(
          `SELECT body FROM entries e WHERE body != 'null' AND NOT EXISTS (SELECT 1 FROM entries s WHERE s.supersedes = e.id)
           ORDER BY json_extract(body, '$.day'), rowid`,
        )
        .all() as Row[];
      return rows.map((r) => parseTxn(JSON.parse(String(r.body))));
    },

    // Entries are never changed in place: an edit is a new entry that supersedes the old one. Recording the same
    // entry twice is a no-op, so an import can be rerun.
    record(t: Txn, supersedes?: string, at = Date.now()) {
      expand(t);
      const body = JSON.stringify(t);
      const prev = db.prepare('SELECT body FROM entries WHERE id = ?').get(t.id) as Row | undefined;
      if (prev) {
        if (prev.body !== body) {
          throw new Error(`Entry ${t.id} already exists with other details; supersede it instead`);
        }
        // Importing a file again after undoing it brings its entries back.
        this.restore(t.id);
        return;
      }
      db.prepare('INSERT INTO entries VALUES (?, ?, ?, ?)').run(t.id, body, supersedes ?? null, at);
    },

    pref<T>(key: string, parse: (raw: unknown) => T, fallback: T): T {
      const r = db.prepare('SELECT value FROM prefs WHERE key = ?').get(key) as Row | undefined;
      if (!r) {
        return fallback;
      }
      try {
        return parse(JSON.parse(String(r.value)));
      } catch {
        return fallback;
      }
    },

    setPref(key: string, value: unknown) {
      db.prepare('INSERT OR REPLACE INTO prefs VALUES (?, ?)').run(key, JSON.stringify(value));
    },

    // An entry that was removed, or null when it wasn't.
    removed(id: string): Txn | null {
      const r = db.prepare("SELECT body FROM entries e WHERE id = ? AND EXISTS (SELECT 1 FROM entries s WHERE s.supersedes = e.id AND s.body = 'null')").get(id) as Row | undefined;
      return r ? parseTxn(JSON.parse(String(r.body))) : null;
    },

    // Takes the marker away, so the entry is back in its old place.
    restore(id: string) {
      db.prepare("DELETE FROM entries WHERE supersedes = ? AND body = 'null'").run(id);
    },

    // Removing is a marker entry, not a deletion, so the ledger keeps its history.
    remove(id: string, at = Date.now()) {
      if (!db.prepare('SELECT 1 FROM entries WHERE id = ?').get(id)) {
        throw new Error(`No entry ${id}`);
      }
      db.prepare("INSERT OR IGNORE INTO entries VALUES (?, 'null', ?, ?)").run(`removed:${id}`, id, at);
    },
  };
}
