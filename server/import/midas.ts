import { createHash } from 'node:crypto';
import { cashOf, parseDay, type AssetId, type Day, type Txn } from '../domain.ts';

const BROKER = 'midas';
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const NOT_DONE = ['İptal edildi', 'Süresi doldu', 'Bekliyor'];

type Row = Record<string, string>;

export function parseCsv(text: string): Row[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        cell += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n') {
      row.push(cell.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += c;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  const [header, ...body] = rows;
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

// Turkish numbers: "$1.234,56", "-$0,15", "₺41,50". "Ücretsiz" means free.
export function parseAmount(s: string) {
  const v = s.trim();
  if (v === '' || v === 'Ücretsiz') {
    return 0;
  }
  const n = Number(v.replace(/[^\d,-]/g, '').replace(',', '.'));
  if (!Number.isFinite(n)) {
    throw new Error(`Not an amount: ${s}`);
  }
  return n;
}

export function parseTurkishDay(s: string): Day {
  const m = /^(\d{1,2}) (\p{L}+) (\d{4})/u.exec(s.trim());
  const month = m ? MONTHS.indexOf(m[2]) + 1 : 0;
  if (!m || month === 0) {
    throw new Error(`Not a date: ${s}`);
  }
  return parseDay(`${m[3]}-${String(month).padStart(2, '0')}-${m[1].padStart(2, '0')}`);
}

export interface Parsed {
  txns: Txn[];
  skipped: number;
  unknown: string[];
  unrecognised: number;
}

// Turns the export into ledger entries. `resolve` says which market a symbol trades on; a symbol it doesn't know
// is reported and its rows left out. The broker's own totals are the cash that moved, so a trade's price is worked
// back from `Toplam`: the fill price in the export is a rounded average.
export function parseMidas(text: string, resolve: (symbol: string) => AssetId | null): Parsed {
  const txns: Txn[] = [];
  const unknown = new Set<string>();
  const seen = new Map<string, number>();
  let skipped = 0;
  let unrecognised = 0;

  for (const r of parseCsv(text)) {
    const label = r['Kayıt'];
    if (NOT_DONE.includes(r['Durum'])) {
      skipped++;
      continue;
    }
    const natural = [label, r['Gerçekleşme tarihi'], r['İşlem tarihi'], r['Temettü ödemesi'], r['Ödenme tarihi'], r['Listede tutar']].join('|');
    const n = seen.get(natural) ?? 0;
    seen.set(natural, n + 1);
    const base = { id: `midas:${createHash('sha1').update(`${natural}|${n}`).digest('hex').slice(0, 16)}`, broker: BROKER };
    const asset = () => {
      const symbol = (r['Sembol'] || label.split(' ')[0]).trim();
      const id = resolve(symbol);
      if (id === null) {
        unknown.add(symbol);
      }
      return id;
    };

    if (r['Emir tipi'] && r['Gerçekleşen işlem'].trim()) {
      const qty = parseAmount(/^[\d.,]+/.exec(r['Gerçekleşen işlem'].trim())?.[0] ?? '');
      const fee = parseAmount(r['İşlem ücreti']);
      const total = parseAmount(r['Toplam']);
      const kind = r['Emir tipi'].endsWith('alış') ? 'buy' : 'sell';
      const id = asset();
      if (id !== null) {
        const price = (kind === 'buy' ? total - fee : total + fee) / qty;
        txns.push({ ...base, day: parseTurkishDay(r['Gerçekleşme tarihi']), kind, asset: id, qty, price, ccy: 'USD', fee, funding: 'cash' });
      }
    } else if (r['Tip'] === 'Dolar alış') {
      txns.push({ ...base, day: parseTurkishDay(r['İşlem tarihi']), kind: 'convert', from: 'TRY', sold: parseAmount(r['Toplam tutar']), ccy: 'USD', bought: parseAmount(r['Alınacak USD']) });
    } else if (r['Tip'] === 'Dolar satış') {
      txns.push({ ...base, day: parseTurkishDay(r['İşlem tarihi']), kind: 'convert', from: 'USD', sold: parseAmount(r['Satılacak USD']), ccy: 'TRY', bought: parseAmount(r['Alınacak TL']) });
    } else if (r['Net temettü tutarı'].trim()) {
      const id = asset();
      if (id !== null) {
        txns.push({ ...base, day: parseTurkishDay(r['Temettü ödemesi']), kind: 'dividend', asset: id, ccy: 'USD', gross: parseAmount(r['Brüt temettü tutarı']), tax: Math.abs(parseAmount(r['Stopaj'])) });
      }
    } else if (r['Elde edilen USD Getirisi'].trim()) {
      txns.push({ ...base, day: parseTurkishDay(r['Ödenme tarihi']), kind: 'interest', asset: cashOf('USD'), ccy: 'USD', gross: parseAmount(r['Elde edilen USD Getirisi']), tax: 0 });
    } else if (r['Tip'] === 'Aktarma' || r['Tip'] === 'Çekme') {
      const ccy = label.startsWith('TL') ? 'TRY' : 'USD';
      txns.push({ ...base, day: parseTurkishDay(r['İşlem tarihi']), kind: r['Tip'] === 'Aktarma' ? 'deposit' : 'withdraw', ccy, amount: parseAmount(r['Tutar']) });
    } else if (r['Tip'] === 'Hesaplar Arası Transfer') {
      // The crypto account isn't in the export, so money to or from it crosses the portfolio's boundary.
      const kind = r['Gönderen hesap'].startsWith('Kripto') ? 'deposit' : 'withdraw';
      txns.push({ ...base, day: parseTurkishDay(r['İşlem tarihi']), kind, ccy: 'USD', amount: parseAmount(r['Tutar']) });
    } else {
      unrecognised++;
    }
  }
  return { txns, skipped, unknown: [...unknown].sort(), unrecognised };
}
