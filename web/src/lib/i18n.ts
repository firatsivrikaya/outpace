import type { ClassId, Freshness, HoldingView, Period } from '../../../shared/view.ts';

export type Lang = 'tr' | 'en';

const tr = {
  brand: 'Outpace',
  nav: ['Genel bakış', 'İşlemler', 'Varlıklar'],
  sample: 'Örnek veri',
  loading: 'Fiyatlar yükleniyor…',
  down: 'Sunucuya ulaşılamıyor. Çalıştığını kontrol edin.',
  empty: { title: 'Henüz işlem yok', note: 'İlk işleminizi ekleyin.', add: 'İşlem ekle' },
  noPrice: (list: string) => `Henüz fiyatı olmayan varlıklar toplamlara dahil değil: ${list}.`,
  tx: {
    title: 'İşlemler',
    balance: { title: 'Bakiyeyi ayarla', note: 'Nakit veya fon için elinizdeki tutarı yazın. Fark, o tarihte giren veya çıkan para olarak kaydedilir.', amount: 'Elinizdeki tutar', pick: 'Seçin', by: 'Giriş türü', save: 'Bakiyeyi ayarla', done: 'Bakiye ayarlandı.', same: 'Bakiye zaten bu tutardaydı.' },
    add: 'İşlem ekle',
    all: 'Tüm işlemler',
    count: (n: number) => `${n} işlem`,
    empty: 'Henüz işlem yok.',
    what: 'Ayrıntı',
    broker: 'Aracı',
    remove: 'Sil',
    confirmRemove: 'Bu işlem silinsin mi? Getiriler yeniden hesaplanır.',
    save: 'Kaydet',
    saved: 'Eklendi.',
    total: (amount: string) => `Toplam ${amount}`,
    kinds: { buy: 'Alış', sell: 'Satış', deposit: 'Para yatırma', withdraw: 'Para çekme', convert: 'Döviz çevirme', dividend: 'Temettü', interest: 'Faiz', fee: 'Ücret', depositOpen: 'Vadeli mevduat' },
    fields: { ccy: 'Para birimi', asset: 'Varlık', qty: 'Miktar', price: 'Birim fiyat', fee: 'Komisyon', funding: 'Para nereden geldi', amount: 'Tutar', from: 'Satılan para birimi', sold: 'Satılan tutar', bought: 'Alınan tutar', gross: 'Brüt tutar', tax: 'Stopaj', rate: 'Yıllık faiz %', matures: 'Vade tarihi' },
    funding: { cash: 'Portföydeki nakit', external: 'Dışarıdan yeni para' },
    proceeds: { label: 'Para nereye gitti', cash: 'Portföyde nakit olarak kaldı', external: 'Portföyden çıktı' },
  },
  assets: {
    title: 'Varlıklar',
    search: 'Varlık ara',
    note: 'ABD hisseleri, altın, kripto, nakit ve eklediğiniz TEFAS fonları ile BIST hisseleri. Mevduat İşlemler sayfasından eklenir.',
    placeholder: 'Sembol ya da ad',
    none: 'Sonuç yok.',
    ticker: 'Sembol',
    name: 'Ad',
    market: 'Piyasa',
  },
  title: 'Genel bakış',
  asOf: (date: string) => `${date} itibarıyla`,
  total: 'Toplam değer',
  paidTotal: (v: string) => `Toplam maliyet ${v}`,
  // Turkish calls the lira TL; other currencies keep their code.
  inflation: (dollars: boolean, p: string) => `${dollars ? 'ABD enflasyonu' : 'Enflasyon'} ${p}`,
  periods: { d: 'Bugün', w: '1H', m: '1A', ytd: 'YB', y: '1Y', all: 'Alıştan beri' } as Record<Period, string>,
  periodsShort: { d: 'Bugün', w: '1H', m: '1A', ytd: 'YB', y: '1Y', all: 'Tümü' } as Record<Period, string>,
  periodLabel: 'Dönem',
  ccyLabel: 'Değerleri göster',
  ahead: (pts: string) => `${pts} önde`,
  behind: (pts: string) => `${pts} geride`,
  oldPrices: 'Bazı fiyatlar güncel değil',
  holdings: 'Varlıklar',
  cols: { asset: 'Varlık', qty: 'Miktar', price: 'Fiyat', bid: 'Alış', ask: 'Satış', value: 'Değer', ret: 'Getiri', real: 'Enflasyon sonrası' },
  show: 'Göster',
  reorder: { start: 'Sırala', done: 'Bitti', up: (name: string) => `${name} yukarı`, down: (name: string) => `${name} aşağı` },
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
    gain: 'Kâr/Zarar',
    trades: 'İşlem geçmişi',
    kinds: { buy: 'Alış', sell: 'Satış' },
    tradeCols: { day: 'Tarih', kind: 'İşlem', qty: 'Miktar', price: 'Fiyat', amount: 'Tutar' },
    source: 'Kaynak',
    valuedAt: 'Değer alış fiyatıyla hesaplanır: bugün satsanız eline geçecek tutar.',
  },
  update: {
    open: 'Güncelle',
    hold: 'Elimdeki',
    price: 'Fiyat',
    newPrice: 'Doğru fiyat',
    yours: 'sizin fiyatınız',
    note: 'Fiyatınız o gün için kullanılır. TEFAS sonraki fiyatı yayınlayınca o geçerli olur.',
    previewUnits: (qty: string, price: string, total: string) => `${qty} × ${price} = ${total}`,
    previewAmount: (amount: string, price: string, units: string) => `${amount}, ${price} fiyatla ${units} adet`,
    previewPrice: (day: string, from: string, to: string) => `${day}: ${from} yerine ${to}`,
    noPrice: 'Bu tarih için fiyat yok.',
    corrected: 'Fiyat düzeltildi.',
    undone: 'Düzeltme geri alındı.',
    corrections: 'Fiyat düzeltmeleriniz',
    undo: 'Geri al',
    cancel: 'Vazgeç',
  },
  theme: { label: 'Tema', system: 'Cihaza göre', light: 'Açık', dark: 'Koyu' },
  footnote: 'Bu ayın enflasyonu TÜİK açıklayana kadar tahminidir.',
};

const en: typeof tr = {
  brand: 'Outpace',
  nav: ['Overview', 'Transactions', 'Assets'],
  sample: 'Sample data',
  loading: 'Loading prices…',
  down: 'Can’t reach the server. Check that it is running.',
  empty: { title: 'No transactions yet', note: 'Add your first transaction.', add: 'Add a transaction' },
  noPrice: (list: string) => `No price yet, so not in the totals: ${list}.`,
  tx: {
    title: 'Transactions',
    balance: { title: 'Set balance', note: 'Type what you hold in cash or a fund. The difference is recorded as money in or out on that date.', amount: 'You hold', pick: 'Choose', by: 'Enter as', save: 'Set balance', done: 'Balance set.', same: 'The balance was already this amount.' },
    add: 'Add a transaction',
    all: 'All transactions',
    count: (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`,
    empty: 'No transactions yet.',
    what: 'Details',
    broker: 'Broker',
    remove: 'Remove',
    confirmRemove: 'Remove this transaction? Returns will be recalculated.',
    save: 'Save',
    saved: 'Added.',
    total: (amount: string) => `Total ${amount}`,
    kinds: { buy: 'Buy', sell: 'Sell', deposit: 'Deposit', withdraw: 'Withdrawal', convert: 'Conversion', dividend: 'Dividend', interest: 'Interest', fee: 'Fee', depositOpen: 'Term deposit' },
    fields: { ccy: 'Currency', asset: 'Asset', qty: 'Quantity', price: 'Unit price', fee: 'Fee', funding: 'Where the money came from', amount: 'Amount', from: 'Currency sold', sold: 'Amount sold', bought: 'Amount bought', gross: 'Gross amount', tax: 'Tax withheld', rate: 'Rate a year %', matures: 'Matures' },
    funding: { cash: 'Cash in the portfolio', external: 'New money from outside' },
    proceeds: { label: 'Where the money went', cash: 'Stayed in the portfolio as cash', external: 'Left the portfolio' },
  },
  assets: {
    title: 'Assets',
    search: 'Search assets',
    note: 'US stocks, gold, crypto, cash, and the TEFAS funds and BIST stocks you add. Term deposits are added on the Transactions page.',
    placeholder: 'Ticker or name',
    none: 'Nothing found.',
    ticker: 'Ticker',
    name: 'Name',
    market: 'Market',
  },
  title: 'Overview',
  asOf: (date: string) => `As of ${date}`,
  total: 'Total value',
  paidTotal: (v: string) => `Cost basis ${v}`,
  inflation: (dollars: boolean, p: string) => `${dollars ? 'US inflation' : 'Inflation'} ${p}`,
  periods: { d: 'Today', w: '1W', m: '1M', ytd: 'YTD', y: '1Y', all: 'Since purchase' },
  periodsShort: { d: 'Today', w: '1W', m: '1M', ytd: 'YTD', y: '1Y', all: 'All' },
  periodLabel: 'Period',
  ccyLabel: 'Show values in',
  ahead: (pts: string) => `${pts} ahead`,
  behind: (pts: string) => `${pts} behind`,
  oldPrices: 'Some prices are not current',
  holdings: 'Holdings',
  cols: { asset: 'Asset', qty: 'Qty', price: 'Price', bid: 'Bid', ask: 'Ask', value: 'Value', ret: 'Return', real: 'After inflation' },
  show: 'Show',
  reorder: { start: 'Reorder', done: 'Done', up: (name: string) => `Move ${name} up`, down: (name: string) => `Move ${name} down` },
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
    gain: 'Unrealized P&L',
    trades: 'Trade history',
    kinds: { buy: 'Buy', sell: 'Sell' },
    tradeCols: { day: 'Date', kind: 'Type', qty: 'Quantity', price: 'Price', amount: 'Amount' },
    source: 'Source',
    valuedAt: 'Value uses the bid: what you would get if you sold today.',
  },
  update: {
    open: 'Update',
    hold: 'What I hold',
    price: 'Price',
    newPrice: 'Correct price',
    yours: 'your price',
    note: 'Your price is used for that day. TEFAS takes over again from its next price.',
    previewUnits: (qty: string, price: string, total: string) => `${qty} × ${price} = ${total}`,
    previewAmount: (amount: string, price: string, units: string) => `${amount} at ${price} is ${units} units`,
    previewPrice: (day: string, from: string, to: string) => `${day}: ${from} becomes ${to}`,
    noPrice: 'No price for this date.',
    corrected: 'Price corrected.',
    undone: 'Correction undone.',
    corrections: 'Your price corrections',
    undo: 'Undo',
    cancel: 'Cancel',
  },
  theme: { label: 'Theme', system: 'System', light: 'Light', dark: 'Dark' },
  footnote: 'This month’s inflation is an estimate until TÜİK publishes it.',
};

export const STRINGS = { tr, en };
export type Strings = typeof tr;

