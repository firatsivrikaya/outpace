// Preloaded into the test server so its feeds get made-up answers and nothing leaves the machine.
const bulletin = (d: string, m: string, y: string) => {
  const r = 40 + Number(m) * 0.5;
  return `<Tarih_Date Tarih="${d}.${m}.${y}"><Currency Kod="USD"><Unit>1</Unit><ForexBuying>${r}</ForexBuying><ForexSelling>${r + 0.1}</ForexSelling></Currency><Currency Kod="EUR"><Unit>1</Unit><ForexBuying>${r + 5}</ForexBuying><ForexSelling>${r + 5.1}</ForexSelling></Currency></Tarih_Date>`;
};
const rows: string[] = [];
for (let i = 0; i < 40; i++) {
  const t = new Date(Date.UTC(2023, 0 + i, 1));
  rows.unshift(`<tr><td>${String(t.getUTCMonth() + 1).padStart(2, '0')}-${t.getUTCFullYear()}</td><td>30</td><td>2.00</td></tr>`);
}
const cpiPage = `<table>${rows.join('')}</table>`;
const blsRows = [] as { year: string; period: string; value: string }[];
for (let i = 0; i < 40; i++) {
  const t = new Date(Date.UTC(2023, i, 1));
  blsRows.push({ year: String(t.getUTCFullYear()), period: `M${String(t.getUTCMonth() + 1).padStart(2, '0')}`, value: String(300 + i) });
}
const fundRows = (code: string) => {
  const out = [];
  for (let i = 0; i < 60; i++) {
    const t = new Date(Date.UTC(2026, 10, 1 - i * 7));
    out.push({ fonKodu: code, fonUnvan: `${code} FUND`, tarih: t.toISOString().slice(0, 10), fiyat: 2 + (60 - i) * 0.01 });
  }
  return out;
};

globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
  const url = String(input);
  const text = (s: string, status = 200) => new Response(s, { status });
  const json = (v: unknown) => new Response(JSON.stringify(v));
  if (url.endsWith('/kurlar/today.xml')) {
    const t = new Date(Date.now() - 864e5).toISOString().slice(0, 10).split('-');
    return text(bulletin(t[2], t[1], t[0]));
  }
  const archive = /kurlar\/\d+\/(\d\d)(\d\d)(\d{4})\.xml/.exec(url);
  if (archive) {
    const day = new Date(Date.UTC(Number(archive[3]), Number(archive[2]) - 1, Number(archive[1]))).getUTCDay();
    return day === 0 || day === 6 ? text('', 404) : text(bulletin(archive[1], archive[2], archive[3]));
  }
  if (url.includes('Tuketici+Fiyatlari')) {
    return text(cpiPage);
  }
  if (url.includes('api.bls.gov')) {
    return json({ Results: { series: [{ data: blsRows }] } });
  }
  if (url.includes('tefas.gov.tr')) {
    return json({ resultList: fundRows(JSON.parse(String(init?.body)).fonKodu) });
  }
  if (url.includes('binance.com')) {
    return json([]);
  }
  if (url.includes('isyatirim')) {
    return json({ value: [] });
  }
  if (url.includes('paper-api.alpaca.markets/v2/assets')) {
    if (!/^GOODKEY\d$/.test(new Headers(init?.headers).get('APCA-API-KEY-ID') ?? '')) {
      return text('', 401);
    }
    const spy = { symbol: 'SPY', name: 'A Made-up Index Fund', exchange: 'ARCA', class: 'us_equity' };
    return json(url.endsWith('/SPY') ? spy : [spy, { symbol: 'ZZZT', name: 'Made-up Test Company', exchange: 'NASDAQ', class: 'us_equity' }]);
  }
  if (url.includes('data.alpaca.markets/v2/stocks/bars')) {
    const bars = Array.from({ length: 420 }, (_, i) => ({ t: new Date(Date.now() - (420 - i) * 864e5).toISOString(), c: 400 + i }));
    return json({ bars: { SPY: bars, QQQ: bars }, next_page_token: null });
  }
  if (url.includes('data.alpaca.markets/v1/corporate-actions')) {
    return json({ corporate_actions: {}, next_page_token: null });
  }
  return text('blocked by fake-fetch', 500);
}) as typeof fetch;
