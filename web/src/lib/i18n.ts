import type { ClassId, Freshness, HoldingView, Period } from '../../../shared/view.ts';

export type Lang = 'tr' | 'en';

const tr = {
  brand: 'Outpace',
  nav: ['Genel bakış', 'İşlemler', 'Varlıklar', "Midas'tan aktar"],
  sample: 'Örnek veri',
  loading: 'Fiyatlar yükleniyor…',
  down: 'Sunucuya ulaşılamıyor. Çalıştığını kontrol edin.',
  empty: { title: 'Henüz işlem yok', note: 'Midas geçmişinizi aktarın ya da ilk işleminizi ekleyin.', imp: "Midas'tan aktar", add: 'İşlem ekle' },
  noPrice: (list: string) => `Henüz fiyatı olmayan varlıklar toplamlara dahil değil: ${list}.`,
  tx: {
    title: 'İşlemler',
    add: 'İşlem ekle',
    all: 'Tüm işlemler',
    count: (n: number) => `${n} işlem`,
    empty: 'Henüz işlem yok.',
    what: 'Ayrıntı',
    broker: 'Aracı',
    remove: 'Sil',
    confirmRemove: 'Bu işlem silinsin mi? Getiriler yeniden hesaplanır.',
    save: 'Kaydet',
    kinds: { buy: 'Alış', sell: 'Satış', deposit: 'Para yatırma', withdraw: 'Para çekme', convert: 'Döviz çevirme', dividend: 'Temettü', interest: 'Faiz', fee: 'Ücret' },
    fields: { ccy: 'Para birimi', asset: 'Varlık', qty: 'Miktar', price: 'Birim fiyat', fee: 'Komisyon', funding: 'Para nereden geldi', amount: 'Tutar', from: 'Satılan para birimi', sold: 'Satılan tutar', bought: 'Alınan tutar', gross: 'Brüt tutar', tax: 'Stopaj' },
    funding: { cash: 'Portföydeki nakit', external: 'Dışarıdan yeni para' },
  },
  assets: {
    title: 'Varlıklar',
    search: 'Varlık ara',
    note: 'ABD hisseleri, altın, nakit ve eklediğiniz TEFAS fonları ile BIST hisseleri. Kripto ve mevduat henüz yok.',
    placeholder: 'Sembol ya da ad',
    none: 'Sonuç yok.',
    ticker: 'Sembol',
    name: 'Ad',
    market: 'Piyasa',
  },
  imp: {
    title: "Midas'tan aktar",
    choose: 'Midas CSV dosyanızı seçin',
    note: 'Önce önizleme görürsünüz. Dosya bu bilgisayardan çıkmaz ve aynı dosyayı iki kez aktarmak bir şey değiştirmez.',
    preview: 'Önizleme',
    summary: (n: number, skipped: number) => `${n} işlem bulundu. İptal edilen veya bekleyen ${skipped} satır atlanacak.`,
    unknown: (list: string) => `Bu semboller bulunamadı: ${list}. Listeler yüklendikten sonra yeniden deneyin.`,
    unrecognised: (n: number) => `${n} satır anlaşılamadı.`,
    consentTitle: 'Sembolleriniz Alpaca’ya gidecek',
    consent: 'Fiyatları almak için işlem yaptığınız semboller Alpaca’ya gönderilir ve bundan sonra da düzenli olarak gönderilmeye devam eder. Adet ve tutarlar gönderilmez.',
    commit: (n: number) => `${n} işlemi aktar`,
    done: (n: number) => `${n} işlem aktarıldı. Fiyatlar birkaç dakikada gelir.`,
    undoTitle: 'Aktarımı geri al',
    undoNote: (n: number) => `Midas’tan gelen ${n} işlem var.`,
    undo: 'Tümünü kaldır',
    undoConfirm: 'Midas’tan gelen tüm işlemler kaldırılsın mı?',
  },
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
  down: 'Can’t reach the server. Check that it is running.',
  empty: { title: 'No transactions yet', note: 'Import your Midas history or add your first transaction.', imp: 'Import from Midas', add: 'Add a transaction' },
  noPrice: (list: string) => `No price yet, so not in the totals: ${list}.`,
  tx: {
    title: 'Transactions',
    add: 'Add a transaction',
    all: 'All transactions',
    count: (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`,
    empty: 'No transactions yet.',
    what: 'Details',
    broker: 'Broker',
    remove: 'Remove',
    confirmRemove: 'Remove this transaction? Returns will be recalculated.',
    save: 'Save',
    kinds: { buy: 'Buy', sell: 'Sell', deposit: 'Deposit', withdraw: 'Withdrawal', convert: 'Conversion', dividend: 'Dividend', interest: 'Interest', fee: 'Fee' },
    fields: { ccy: 'Currency', asset: 'Asset', qty: 'Quantity', price: 'Unit price', fee: 'Fee', funding: 'Where the money came from', amount: 'Amount', from: 'Currency sold', sold: 'Amount sold', bought: 'Amount bought', gross: 'Gross amount', tax: 'Tax withheld' },
    funding: { cash: 'Cash in the portfolio', external: 'New money from outside' },
  },
  assets: {
    title: 'Assets',
    search: 'Search assets',
    note: 'US stocks, gold, cash, and the TEFAS funds and BIST stocks you add. Crypto and deposits are not here yet.',
    placeholder: 'Ticker or name',
    none: 'Nothing found.',
    ticker: 'Ticker',
    name: 'Name',
    market: 'Market',
  },
  imp: {
    title: 'Import from Midas',
    choose: 'Choose your Midas CSV',
    note: 'You see a preview first. The file stays on this computer, and importing the same file twice changes nothing.',
    preview: 'Preview',
    summary: (n: number, skipped: number) => `${n} transactions found. ${skipped} cancelled or pending rows will be skipped.`,
    unknown: (list: string) => `These tickers were not found: ${list}. Try again once the lists have loaded.`,
    unrecognised: (n: number) => `${n} rows could not be read.`,
    consentTitle: 'Your tickers will go to Alpaca',
    consent: 'To get prices, the tickers you have traded are sent to Alpaca, now and on every price update after this. Quantities and amounts are not sent.',
    commit: (n: number) => `Import ${n} transactions`,
    done: (n: number) => `${n} transactions imported. Prices arrive within a few minutes.`,
    undoTitle: 'Undo the import',
    undoNote: (n: number) => `${n} transactions came from Midas.`,
    undo: 'Remove them all',
    undoConfirm: 'Remove every transaction that came from Midas?',
  },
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

