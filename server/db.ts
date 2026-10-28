import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseAssetId, parseCcy, parseDay, type Asset, type Day, type Txn } from './domain.ts';
import type { Point } from './series.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY, market TEXT NOT NULL, symbol TEXT NOT NULL, quote TEXT NOT NULL, unit TEXT NOT NULL,
  name_en TEXT NOT NULL, name_tr TEXT NOT NULL, price_series TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY, asset_id TEXT NOT NULL REFERENCES assets(id), day TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('buy', 'sell')), qty REAL NOT NULL, price REAL NOT NULL, ccy TEXT NOT NULL,
  fee REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS points (
  series TEXT NOT NULL, day TEXT NOT NULL, bid REAL NOT NULL, ask REAL, PRIMARY KEY (series, day)
);
CREATE TABLE IF NOT EXISTS misses (series TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (series, day));
CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY, fetched_at INTEGER, as_of TEXT, attempted_at INTEGER, error TEXT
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

export type Store = ReturnType<typeof openStore>;

export function openStore(path: string) {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }
  const db = new DatabaseSync(path);
  db.exec(SCHEMA);
  const upsertPoint = db.prepare('INSERT OR REPLACE INTO points (series, day, bid, ask) VALUES (?, ?, ?, ?)');

  return {
    db,

    assets(): Asset[] {
      return (db.prepare('SELECT * FROM assets ORDER BY id').all() as Row[]).map((r) => ({
        id: parseAssetId(String(r.id)),
        market: String(r.market),
        symbol: String(r.symbol),
        quote: parseCcy(String(r.quote)),
        unit: oneOf(r.unit, ['share', 'g']),
        names: { en: String(r.name_en), tr: String(r.name_tr) },
        priceSeries: String(r.price_series),
      }));
    },

    putAsset(a: Asset) {
      db.prepare('INSERT OR REPLACE INTO assets VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
        a.id, a.market, a.symbol, a.quote, a.unit, a.names.en, a.names.tr, a.priceSeries,
      );
    },

    transactions(): Txn[] {
      return (db.prepare('SELECT * FROM transactions ORDER BY day, id').all() as Row[]).map((r) => ({
        id: String(r.id),
        assetId: parseAssetId(String(r.asset_id)),
        day: parseDay(String(r.day)),
        kind: oneOf(r.kind, ['buy', 'sell']),
        qty: Number(r.qty),
        price: Number(r.price),
        ccy: parseCcy(String(r.ccy)),
        fee: Number(r.fee),
      }));
    },

    putTxn(t: Txn) {
      db.prepare('INSERT OR REPLACE INTO transactions VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
        t.id, t.assetId, t.day, t.kind, t.qty, t.price, t.ccy, t.fee,
      );
    },

    points(series: string): Point[] {
      return (db.prepare('SELECT day, bid, ask FROM points WHERE series = ? ORDER BY day').all(series) as Row[]).map((r) => ({
        day: parseDay(String(r.day)),
        bid: Number(r.bid),
        ...(r.ask === null ? {} : { ask: Number(r.ask) }),
      }));
    },

    putPoints(series: string, points: Point[]) {
      db.exec('BEGIN');
      for (const p of points) {
        upsertPoint.run(series, p.day, p.bid, p.ask ?? null);
      }
      db.exec('COMMIT');
    },

    missed(series: string, day: Day) {
      return db.prepare('SELECT 1 FROM misses WHERE series = ? AND day = ?').get(series, day) !== undefined;
    },

    putMiss(series: string, day: Day) {
      db.prepare('INSERT OR IGNORE INTO misses VALUES (?, ?)').run(series, day);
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
