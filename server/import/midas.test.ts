import { describe, expect, it } from 'vitest';
import type { AssetId, Txn } from '../domain.ts';
import { expand } from '../ledger.ts';
import { parseAmount, parseCsv, parseMidas, parseTurkishDay } from './midas.ts';

// Made-up rows in the export's columns. None of it comes from a real account.
const COLS = ['Sıra', 'Kayıt', 'Sembol', 'Listede tutar', 'Durum', 'Brüt temettü tutarı', 'Stopaj', 'Net temettü tutarı', 'Temettü ödemesi', 'Emir tipi', 'Gerçekleşme tarihi', 'Gerçekleşen işlem', 'İşlem ücreti', 'Toplam', 'Tip', 'Alınacak USD', 'Satılacak TL', 'Toplam tutar', 'İşlem tarihi', 'Tutar', 'Elde edilen USD Getirisi', 'Ödenme tarihi', 'Gönderen hesap', 'Satılacak USD', 'Alınacak TL', 'Tüm detaylar'];
const quote = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const csv = (rows: Record<string, string>[]) => '﻿' + [COLS, ...rows.map((r) => COLS.map((c) => r[c] ?? ''))].map((r) => r.map(quote).join(',')).join('\n');

const rows: Record<string, string>[] = [
  { 'Kayıt': 'TL aktarma', 'Durum': 'Gerçekleşti', 'Tip': 'Aktarma', 'İşlem tarihi': '2 Ocak 2025, 10:00:00', 'Tutar': '₺41.000,00', 'Tüm detaylar': 'satır bir\nsatır iki' },
  { 'Kayıt': 'USD/TL alış', 'Durum': 'Gerçekleşti', 'Tip': 'Dolar alış', 'Alınacak USD': '$1.000,00', 'Satılacak TL': '₺41.000,00', 'Toplam tutar': '₺41.000,00', 'İşlem tarihi': '3 Ocak 2025, 10:00:00' },
  { 'Kayıt': 'FAKE limit alış', 'Sembol': 'FAKE', 'Durum': 'Gerçekleşti', 'Emir tipi': 'Limit alış', 'Gerçekleşme tarihi': '6 Ocak 2025, 17:00:00', 'Gerçekleşen işlem': '2,5 pay için $160,00', 'İşlem ücreti': '$1,50', 'Toplam': '$401,50' },
  { 'Kayıt': 'FAKE piyasa satış', 'Sembol': 'FAKE', 'Durum': 'Gerçekleşti', 'Emir tipi': 'Piyasa satış', 'Gerçekleşme tarihi': '1 Şubat 2025, 17:00:00', 'Gerçekleşen işlem': '1 pay için $200,00', 'İşlem ücreti': 'Ücretsiz', 'Toplam': '$200,00' },
  { 'Kayıt': 'FAKE USD temettü', 'Sembol': 'FAKE', 'Durum': 'Gerçekleşti', 'Brüt temettü tutarı': '$1,00', 'Stopaj': '-$0,15', 'Net temettü tutarı': '$0,85', 'Temettü ödemesi': '10 Mart 2025' },
  { 'Kayıt': 'USD nema getirisi', 'Durum': 'Ödendi', 'Elde edilen USD Getirisi': '$2,00', 'Ödenme tarihi': '1 Nisan 2025' },
  { 'Kayıt': 'Hesaplar arası transfer', 'Durum': 'Gerçekleşti', 'Tip': 'Hesaplar Arası Transfer', 'İşlem tarihi': '2 Nisan 2025, 10:00:00', 'Tutar': '$50,00', 'Gönderen hesap': 'Yatırım Hesabı' },
  { 'Kayıt': 'USD/TL satış', 'Durum': 'Gerçekleşti', 'Tip': 'Dolar satış', 'Satılacak USD': '$100,00', 'Alınacak TL': '₺4.200,00', 'İşlem tarihi': '3 Nisan 2025, 10:00:00' },
  { 'Kayıt': 'FAKE limit alış', 'Sembol': 'FAKE', 'Durum': 'İptal edildi', 'Emir tipi': 'Limit alış' },
  { 'Kayıt': 'FAKE temettü', 'Sembol': 'FAKE', 'Durum': 'Bekliyor', 'Temettü ödemesi': '1 Aralık 2025' },
];
const resolve = (s: string) => (s === 'FAKE' ? ('NASDAQ:FAKE' as AssetId) : null);

describe('Midas export', () => {
  const parsed = parseMidas(csv(rows), resolve);
  const of = <K extends Txn['kind']>(kind: K) => parsed.txns.filter((t) => t.kind === kind) as (Txn & { kind: K })[];

  it('reads quoted fields that span lines, Turkish numbers and dates', () => {
    expect(parseCsv(csv(rows))[0]['Tüm detaylar']).toBe('satır bir\nsatır iki');
    expect(parseAmount('$1.234,56')).toBe(1234.56);
    expect(parseAmount('-$0,15')).toBe(-0.15);
    expect(parseAmount('Ücretsiz')).toBe(0);
    expect(parseTurkishDay('6 Ağustos 2025, 17:00:00')).toBe('2025-08-06');
    expect(() => parseTurkishDay('6 Ağustos')).toThrow();
  });

  it('skips cancelled and pending rows and recognises the rest', () => {
    expect(parsed.skipped).toBe(2);
    expect(parsed.unrecognised).toBe(0);
    expect(parsed.txns).toHaveLength(8);
  });

  it('takes a trade’s cash from Toplam: (401.50 - 1.50) / 2.5 = $160 a share', () => {
    const [buy] = of('buy');
    expect(buy).toMatchObject({ day: '2025-01-06', asset: 'NASDAQ:FAKE', qty: 2.5, fee: 1.5, ccy: 'USD', funding: 'cash' });
    expect(buy.price).toBeCloseTo(160, 12);
    expect(of('sell')[0]).toMatchObject({ qty: 1, price: 200, fee: 0 });
  });

  it('turns transfers, conversions, dividends and interest into their ledger kinds', () => {
    expect(of('deposit')[0]).toMatchObject({ ccy: 'TRY', amount: 41_000 });
    expect(of('convert')[0]).toMatchObject({ from: 'TRY', sold: 41_000, ccy: 'USD', bought: 1000 });
    expect(of('convert')[1]).toMatchObject({ from: 'USD', sold: 100, ccy: 'TRY', bought: 4200 });
    expect(of('dividend')[0]).toMatchObject({ day: '2025-03-10', gross: 1, tax: 0.15 });
    expect(of('interest')[0]).toMatchObject({ asset: 'CASH:USD', gross: 2, tax: 0 });
    expect(of('withdraw')[0]).toMatchObject({ ccy: 'USD', amount: 50 });
  });

  it('gives every entry balanced postings and an id that survives re-exporting', () => {
    parsed.txns.forEach((t) => expand(t));
    expect(parseMidas(csv(rows), resolve).txns.map((t) => t.id)).toEqual(parsed.txns.map((t) => t.id));
    expect(new Set(parsed.txns.map((t) => t.id)).size).toBe(parsed.txns.length);
  });

  it('reports a symbol it cannot place and leaves its rows out', () => {
    const none = parseMidas(csv(rows), () => null);
    expect(none.unknown).toEqual(['FAKE']);
    expect(none.txns.some((t) => 'asset' in t && t.asset === null)).toBe(false);
  });
});
