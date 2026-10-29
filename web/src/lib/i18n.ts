import type { ClassId, Freshness, HoldingView, Period } from '../../../shared/view.ts';

export type Lang = 'tr' | 'en';

const tr = {
  brand: 'Outpace',
  nav: ['Genel bakış', 'İşlemler', 'Varlıklar', "Midas'tan aktar"],
  sample: 'Örnek veri',
  loading: 'Fiyatlar yükleniyor…',
  title: 'Genel bakış',
  asOf: (date: string) => `${date} itibarıyla`,
  total: 'Toplam değer',
  paidTotal: (v: string) => `Toplam maliyet ${v}`,
  // Turkish calls the lira TL; other currencies keep their code.
  ccyCol: (c: string) => (c === 'TRY' ? 'TL' : c),
  homeRet: (c: string) => `${c === 'TRY' ? 'TL' : c} getirisi`,
  usdRet: 'Dolar getirisi',
  realRet: 'Reel getiri',
  cpi: (p: string) => `TÜFE ${p}`,
  periods: { d: 'Bugün', w: '1H', m: '1A', ytd: 'YB', y: '1Y', all: 'Alıştan beri' } as Record<Period, string>,
  periodsShort: { d: 'Bugün', w: '1H', m: '1A', ytd: 'YB', y: '1Y', all: 'Tümü' } as Record<Period, string>,
  periodLabel: 'Dönem',
  ccyLabel: 'Değerleri göster',
  bench: 'Kıyas',
  benchNote: 'Aynı parayı aynı günlerde buna yatırsaydınız',
  benchCols: { name: 'Endeks', ret: (c: string) => `Getirisi (${c === 'TRY' ? 'TL' : c})`, you: 'Siz' },
  ahead: (pts: string) => `${pts} önde`,
  behind: (pts: string) => `${pts} geride`,
  sources: 'Fiyat kaynakları',
  oldPrices: 'Bazı fiyatlar güncel değil',
  holdings: 'Varlıklar',
  cols: { asset: 'Varlık', qty: 'Miktar', price: 'Fiyat', bid: 'Alış', ask: 'Satış', value: 'Değer', usd: 'USD', real: 'Reel' },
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
  priceOf: (date: string) => `${date} fiyatı`,
  // One line per source that is not live, naming what it means for the prices shown.
  notice: (state: Freshness, name: string, ago: string, date: string) =>
    state === 'failed'
      ? `${name} yanıt vermiyor. Fiyatlar ${date} tarihli.`
      : state === 'stale'
        ? `${name} fiyatları ${ago} güncellenmedi.`
        : `${name} bugünkü fiyatı henüz yayımlamadı. ${date} fiyatı kullanılıyor.`,
  unit: (h: Pick<HoldingView, 'unit' | 'cls'>, qty: string) =>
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
  footnote: (rate: string) =>
    `Reel getiri TÜİK TÜFE ile hesaplanır. Bu ayın enflasyonu açıklanmadığı için tahmindir. Endeksler temettüler dahil, o günkü dolar kuruyla. Dolar değerleri TL tutarı bankanın dolar satış kuruyla (${rate}) çevirir.`,
};

const en: typeof tr = {
  brand: 'Outpace',
  nav: ['Overview', 'Transactions', 'Assets', 'Import from Midas'],
  sample: 'Sample data',
  loading: 'Loading prices…',
  title: 'Overview',
  asOf: (date: string) => `As of ${date}`,
  total: 'Total value',
  paidTotal: (v: string) => `Cost basis ${v}`,
  ccyCol: (c: string) => c,
  homeRet: (c: string) => `${c} return`,
  usdRet: 'USD return',
  realRet: 'Real return',
  cpi: (p: string) => `CPI ${p}`,
  periods: { d: 'Today', w: '1W', m: '1M', ytd: 'YTD', y: '1Y', all: 'Since purchase' },
  periodsShort: { d: 'Today', w: '1W', m: '1M', ytd: 'YTD', y: '1Y', all: 'All' },
  periodLabel: 'Period',
  ccyLabel: 'Show values in',
  bench: 'Benchmarks',
  benchNote: 'Had the same money gone into it on the same days',
  benchCols: { name: 'Benchmark', ret: (c: string) => `Its return (${c})`, you: 'You' },
  ahead: (pts: string) => `${pts} ahead`,
  behind: (pts: string) => `${pts} behind`,
  sources: 'Price sources',
  oldPrices: 'Some prices are not current',
  holdings: 'Holdings',
  cols: { asset: 'Asset', qty: 'Qty', price: 'Price', bid: 'Bid', ask: 'Ask', value: 'Value', usd: 'USD', real: 'Real' },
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
  priceOf: (date: string) => `${date} price`,
  notice: (state: Freshness, name: string, ago: string, date: string) =>
    state === 'failed'
      ? `${name} is not answering. Prices are from ${date}.`
      : state === 'stale'
        ? `${name} prices were last updated ${ago}.`
        : `${name} has not published today’s price yet. Using the ${date} price.`,
  unit: (h: Pick<HoldingView, 'unit' | 'cls'>, qty: string) =>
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
  footnote: (rate: string) =>
    `Real return uses TÜİK CPI. This month’s inflation is not out yet, so it is estimated. Benchmarks include dividends, at each day’s dollar rate. USD values convert lira at the bank’s dollar selling rate (${rate}).`,
};

export const STRINGS = { tr, en };
export type Strings = typeof tr;

