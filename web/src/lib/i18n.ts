import type { ClassId, Freshness, Holding, Period } from './sample.ts';

export type Lang = 'tr' | 'en';

const tr = {
  brand: 'Outpace',
  nav: ['Genel bakış', 'İşlemler', 'Varlıklar', "Midas'tan aktar"],
  sample: 'Örnek veri',
  title: 'Genel bakış',
  asOf: '28 Ekim 2026 itibarıyla',
  total: 'Toplam değer',
  paidTotal: (v: string) => `Toplam maliyet ${v}`,
  tryRet: 'TL getirisi',
  usdRet: 'Dolar getirisi',
  realRet: 'Reel getiri',
  cpi: (p: string) => `TÜFE ${p}`,
  periods: { d: 'Bugün', w: '1H', m: '1A', ytd: 'YB', y: '1Y', all: 'Alıştan beri' } as Record<Period, string>,
  periodsShort: { d: 'Bugün', w: '1H', m: '1A', ytd: 'YB', y: '1Y', all: 'Tümü' } as Record<Period, string>,
  periodLabel: 'Dönem',
  ccyLabel: 'Değerleri göster',
  bench: 'Kıyas',
  benchNote: 'Aynı parayı aynı günlerde buna yatırsaydınız',
  benchCols: { name: 'Endeks', ret: (ccy: 'TRY' | 'USD') => `Getirisi (${ccy === 'TRY' ? 'TL' : 'USD'})`, you: 'Siz' },
  ahead: (pts: string) => `${pts} önde`,
  behind: (pts: string) => `${pts} geride`,
  sources: 'Fiyat kaynakları',
  oldPrices: 'Bazı fiyatlar güncel değil',
  holdings: 'Varlıklar',
  cols: { asset: 'Varlık', qty: 'Miktar', price: 'Fiyat', bid: 'Alış', ask: 'Satış', value: 'Değer', try: 'TL', usd: 'USD', real: 'Reel' },
  show: 'Göster',
  classes: {
    gold: 'Altın',
    fx: 'Döviz ve nakit',
    fund: 'TEFAS fonları',
    deposit: 'Mevduat',
    bist: 'BIST',
    crypto: 'Kripto',
    us: 'ABD hisseleri',
  } as Record<ClassId, string>,
  share: (s: string) => `portföyün ${s}`,
  state: { live: 'Canlı', pending: 'Bekleniyor', stale: 'Eski', failed: 'Yanıt yok' } as Record<Freshness, string>,
  ago: (min: number) =>
    min < 1 ? 'az önce' : min < 60 ? `${Math.round(min)} dk önce` : min < 1440 ? `${Math.round(min / 60)} sa önce` : `${Math.round(min / 1440)} gün önce`,
  fundPrice: '27 Eki fiyatı',
  lastClose: 'dünkü kapanış',
  notices: {
    bazaar: 'Kapalıçarşı fiyatları 2 saattir güncellenmedi. Altın sikkeler ve bilezik son alınan fiyatla gösteriliyor.',
    bist: 'İş Yatırım yanıt vermiyor. BIST hisseleri dünkü kapanışla gösteriliyor.',
    tefas: 'TEFAS bugünkü fiyatları akşam yayımlar. Fonlar 27 Ekim fiyatıyla gösteriliyor.',
  },
  unit: (h: Holding, qty: string) =>
    h.unit === 'g'
      ? `${qty} g`
      : h.unit === 'piece'
        ? `${qty} adet`
        : h.unit === 'share'
          ? h.cls === 'fund'
            ? `${qty} pay`
            : `${qty} adet`
          : qty,
  detail: {
    spread: 'Makas',
    cost: 'Ortalama maliyet',
    bought: 'İlk alım',
    paid: 'Toplam maliyet',
    now: 'Piyasa değeri',
    gain: 'Kâr/Zarar',
    trades: 'İşlem geçmişi',
    kinds: { buy: 'Alış', sell: 'Satış' },
    tradeCols: { day: 'Tarih', kind: 'İşlem', qty: 'Miktar', price: 'Fiyat', amount: 'Tutar' },
    paidNote: 'Toplam maliyet, bugün elinizdeki miktarın alındığı günlerin kuruyla maliyetidir.',
    source: 'Kaynak',
    valuedAt: 'Değer alış fiyatıyla hesaplanır: bugün satsanız eline geçecek tutar.',
  },
  theme: { label: 'Tema', system: 'Cihaza göre', light: 'Açık', dark: 'Koyu' },
  footnote:
    'Reel getiri TÜİK TÜFE ile hesaplanır. Bu ayın enflasyonu açıklanmadığı için tahmindir. S&P 500 ve Nasdaq 100 temettüler dahil, o günkü dolar kuruyla. Dolar değerleri TL tutarı bankanın dolar satış kuruyla (49,79) çevirir.',
};

const en: typeof tr = {
  brand: 'Outpace',
  nav: ['Overview', 'Transactions', 'Assets', 'Import from Midas'],
  sample: 'Sample data',
  title: 'Overview',
  asOf: 'As of 28 October 2026',
  total: 'Total value',
  paidTotal: (v: string) => `Cost basis ${v}`,
  tryRet: 'TRY return',
  usdRet: 'USD return',
  realRet: 'Real return',
  cpi: (p: string) => `CPI ${p}`,
  periods: { d: 'Today', w: '1W', m: '1M', ytd: 'YTD', y: '1Y', all: 'Since purchase' },
  periodsShort: { d: 'Today', w: '1W', m: '1M', ytd: 'YTD', y: '1Y', all: 'All' },
  periodLabel: 'Period',
  ccyLabel: 'Show values in',
  bench: 'Benchmarks',
  benchNote: 'Had the same money gone into it on the same days',
  benchCols: { name: 'Benchmark', ret: (ccy: 'TRY' | 'USD') => `Its return (${ccy})`, you: 'You' },
  ahead: (pts: string) => `${pts} ahead`,
  behind: (pts: string) => `${pts} behind`,
  sources: 'Price sources',
  oldPrices: 'Some prices are not current',
  holdings: 'Holdings',
  cols: { asset: 'Asset', qty: 'Qty', price: 'Price', bid: 'Bid', ask: 'Ask', value: 'Value', try: 'TRY', usd: 'USD', real: 'Real' },
  show: 'Show',
  classes: {
    gold: 'Gold',
    fx: 'FX and cash',
    fund: 'TEFAS funds',
    deposit: 'Deposits',
    bist: 'BIST',
    crypto: 'Crypto',
    us: 'US stocks',
  },
  share: (s: string) => `${s} of portfolio`,
  state: { live: 'Live', pending: 'Waiting', stale: 'Old', failed: 'No answer' },
  ago: (min: number) =>
    min < 1 ? 'just now' : min < 60 ? `${Math.round(min)} min ago` : min < 1440 ? `${Math.round(min / 60)} h ago` : `${Math.round(min / 1440)} d ago`,
  fundPrice: '27 Oct price',
  lastClose: 'yesterday’s close',
  notices: {
    bazaar: 'Grand Bazaar prices are 2 hours old. Gold coins and bracelets use the last price received.',
    bist: 'İş Yatırım is not answering. BIST stocks use yesterday’s close.',
    tefas: 'TEFAS publishes today’s prices in the evening. Funds use the 27 October price.',
  },
  unit: (h: Holding, qty: string) =>
    h.unit === 'g' ? `${qty} g` : h.unit === 'piece' ? `${qty} pcs` : h.unit === 'share' ? `${qty} sh` : qty,
  detail: {
    spread: 'Spread',
    cost: 'Average cost',
    bought: 'First purchase',
    paid: 'Cost basis',
    now: 'Market value',
    gain: 'Unrealized P&L',
    trades: 'Trade history',
    kinds: { buy: 'Buy', sell: 'Sell' },
    tradeCols: { day: 'Date', kind: 'Type', qty: 'Quantity', price: 'Price', amount: 'Amount' },
    paidNote: 'Cost basis is what the quantity you hold today cost, at the rates of the days you bought it.',
    source: 'Source',
    valuedAt: 'Value uses the bid: what you would get if you sold today.',
  },
  theme: { label: 'Theme', system: 'System', light: 'Light', dark: 'Dark' },
  footnote:
    'Real return uses TÜİK CPI. This month’s inflation is not out yet, so it is estimated. S&P 500 and Nasdaq 100 include dividends, at each day’s dollar rate. USD values convert lira at the bank’s dollar selling rate (49.79).',
};

export const STRINGS = { tr, en };
export type Strings = typeof tr;

interface Named {
  name: string;
  detail?: string;
  en?: { name?: string; detail?: string };
}

// Data carries its Turkish name and, where it differs, an English one.
export const nameIn = (lang: Lang, x: Named) => (lang === 'en' && x.en?.name) || x.name;
export const detailIn = (lang: Lang, x: Named) => (lang === 'en' && x.en?.detail) || x.detail;
