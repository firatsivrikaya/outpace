import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, NativeSelect } from '@/components/ui/input';
import { asCcy, CCYS, type AssetView, type Ccy, type EntryView, type HoldingView } from '../../../shared/view.ts';
import { Labelled, Problem } from '../bits.tsx';
import { api } from '../lib/api.ts';
import type { Format } from '../lib/format.ts';
import type { Lang, Strings } from '../lib/i18n.ts';
import { usePriceOn } from '../lib/price.ts';
import { useSave } from '../lib/useSave.ts';

type Kind = EntryView['kind'];
type Field = 'asset' | 'qty' | 'price' | 'fee' | 'funding' | 'amount' | 'from' | 'sold' | 'bought' | 'gross' | 'tax' | 'rate' | 'matures';

// What each kind of entry asks for, in form order.
const FIELDS: Record<Kind, Field[]> = {
  buy: ['asset', 'qty', 'price', 'fee', 'funding'],
  sell: ['asset', 'qty', 'price', 'fee', 'funding'],
  deposit: ['amount'],
  withdraw: ['amount'],
  convert: ['from', 'sold', 'bought'],
  dividend: ['asset', 'gross', 'tax'],
  interest: ['asset', 'gross', 'tax'],
  fee: ['amount'],
  depositOpen: ['amount', 'rate', 'tax', 'matures', 'funding'],
};
const KINDS = Object.keys(FIELDS) as Kind[];
const NUMBERS: Field[] = ['qty', 'price', 'fee', 'amount', 'sold', 'bought', 'gross', 'tax', 'rate'];

interface EntryFormProps {
  lang: Lang;
  s: Strings;
  f: Format;
  today: string;
  held: HoldingView[];
  editing: EntryView | null;
  onCancel: () => void;
  onAdded: () => void;
}

const assetOf = (e: EntryView | null) => (e && 'asset' in e ? e.asset : null);

// The form's text for an entry, with a deposit's rate and tax back in percent.
function valuesOf(e: EntryView, f: Format): Partial<Record<Field, string>> {
  const percent = (v: number) => f.editable(Number((v * 100).toFixed(6)));
  const blank = { funding: 'cash', from: 'USD', fee: '0', tax: '0' };
  switch (e.kind) {
    case 'buy':
    case 'sell':
      return { ...blank, funding: e.funding, qty: f.editable(e.qty), price: f.editable(e.price), fee: f.editable(e.fee) };
    case 'deposit':
    case 'withdraw':
    case 'fee':
      return { ...blank, amount: f.editable(e.amount) };
    case 'convert':
      return { ...blank, from: e.from, sold: f.editable(e.sold), bought: f.editable(e.bought) };
    case 'dividend':
    case 'interest':
      return { ...blank, gross: f.editable(e.gross), tax: f.editable(e.tax) };
    case 'depositOpen':
      return { ...blank, funding: e.funding, amount: f.editable(e.amount), tax: percent(e.tax), rate: percent(e.rate), matures: e.matures };
  }
}

export function EntryForm({ lang, s, f, today, held, editing, onCancel, onAdded }: EntryFormProps) {
  const [kind, setKind] = useState<Kind>('buy');
  const [day, setDay] = useState(today);
  const [ccy, setCcy] = useState<Ccy>('TRY');
  const [values, setValues] = useState<Partial<Record<Field, string>>>({ funding: 'cash', from: 'USD', fee: '0', tax: '0' });
  const [asset, setAsset] = useState<AssetView | null>(null);
  const { saving, error, done, run, reset } = useSave();
  const top = useRef<HTMLDivElement>(null);
  const set = (k: Field, v: string) => setValues((x) => ({ ...x, [k]: v }));
  const blank = () => {
    setValues((x) => ({ funding: x.funding ?? 'cash', from: x.from ?? 'USD', fee: '0', tax: '0' }));
    setAsset(null);
  };

  // Before paint, so an edit never shows its title over the blank form.
  useLayoutEffect(() => {
    if (!editing) {
      // Leaving an edit must not carry its date or settings into the next entry.
      setKind('buy');
      setDay(today);
      setCcy('TRY');
      setValues({ funding: 'cash', from: 'USD', fee: '0', tax: '0' });
      setAsset(null);
      return;
    }
    reset();
    setKind(editing.kind);
    setDay(editing.day);
    setCcy(editing.ccy);
    setValues(valuesOf(editing, f));
    const id = assetOf(editing) ?? '';
    const [market, symbol] = id.split(':');
    const h = held.find((x) => x.id === id);
    setAsset(id ? { id, market, symbol, quote: editing.ccy, names: h?.names ?? { en: symbol, tr: symbol } } : null);
    top.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [editing]);
  const fields = FIELDS[kind];
  const holding = held.find((h) => h.id === asset?.id);
  // The day's price goes in by itself until the user types their own.
  const suggested = usePriceOn(!editing && (kind === 'buy' || kind === 'sell') && asset ? asset.id : null, day);
  const lastSuggested = useRef('');
  useEffect(() => {
    if (suggested === undefined) {
      return;
    }
    const text = suggested === null ? '' : f.editable(Number(suggested.toFixed(6)));
    const before = lastSuggested.current;
    setValues((x) => (!x.price || x.price === before ? { ...x, price: text } : x));
    lastSuggested.current = text;
  }, [suggested, f]);
  const worth = fields.includes('price') ? (f.parse(values.qty ?? '') ?? 0) * (f.parse(values.price ?? '') ?? 0) : 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const body: Record<string, unknown> = { kind, day, ccy };
      for (const k of fields) {
        if (k === 'asset') {
          body.asset = asset?.id;
        } else if (NUMBERS.includes(k)) {
          const n = f.parse(values[k] ?? '');
          if (n === null) {
            throw new Error(s.update.badNumber);
          }
          body[k] = n;
        } else {
          body[k] = values[k];
        }
      }
      // A deposit's rate and tax are typed as percentages.
      if (kind === 'depositOpen') {
        body.rate = Number(body.rate) / 100;
        body.tax = Number(body.tax) / 100;
      }
      if (kind === 'fee') {
        body.asset = assetOf(editing);
      }
      await (editing ? api.editEntry(editing.id, body) : api.addEntry(body));
      blank();
      onAdded();
      return editing ? s.tx.changed : s.tx.saved;
    });
  };

  return (
    <Card ref={top}>
      <CardHeader>
        <CardTitle>{editing ? s.tx.editTitle : s.tx.add}</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Labelled label={s.detail.tradeCols.kind}>
            <NativeSelect value={kind} onChange={(e) => setKind(KINDS.find((k) => k === e.target.value) ?? kind)}>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {s.tx.kinds[k]}
                </option>
              ))}
            </NativeSelect>
          </Labelled>
          <Labelled label={s.detail.tradeCols.day}>
            <Input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} required />
          </Labelled>
          {fields.map((k) =>
            k === 'asset' ? (
              <Labelled key={k} label={s.tx.fields.asset} className="col-span-2">
                <AssetPicker
                  lang={lang}
                  s={s}
                  value={asset}
                  onPick={(a) => {
                    setAsset(a);
                    if (a) {
                      setCcy(a.quote);
                    }
                  }}
                />
              </Labelled>
            ) : k === 'funding' ? (
              <Labelled key={k} label={kind === 'sell' ? s.tx.proceeds.label : s.tx.fields.funding} className="col-span-2">
                <NativeSelect value={values.funding} onChange={(e) => set('funding', e.target.value)}>
                  <option value="cash">{kind === 'sell' ? s.tx.proceeds.cash : s.tx.funding.cash}</option>
                  <option value="external">{kind === 'sell' ? s.tx.proceeds.external : s.tx.funding.external}</option>
                </NativeSelect>
              </Labelled>
            ) : k === 'matures' ? (
              <Labelled key={k} label={s.tx.fields.matures}>
                <Input type="date" min={day} value={values.matures ?? ''} onChange={(e) => set('matures', e.target.value)} required />
              </Labelled>
            ) : k === 'from' ? (
              <Labelled key={k} label={s.tx.fields.from}>
                <NativeSelect value={values.from} onChange={(e) => set('from', e.target.value)}>
                  {CCYS.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </NativeSelect>
              </Labelled>
            ) : (
              <Labelled key={k} label={s.tx.fields[k]}>
                <Input inputMode="decimal" value={values[k] ?? ''} onChange={(e) => set(k, e.target.value)} required />
                {k === 'qty' && kind === 'sell' && holding && (
                  <button type="button" className="text-xs text-foreground underline underline-offset-2" onClick={() => set('qty', f.editable(holding.qty + (editing?.kind === 'sell' && editing.asset === holding.id ? editing.qty : 0)))}>
                    {s.tx.sellAll}
                  </button>
                )}
              </Labelled>
            ),
          )}
          <Labelled label={s.tx.fields.ccy}>
            <NativeSelect value={ccy} onChange={(e) => setCcy(asCcy(e.target.value) ?? ccy)}>
              {CCYS.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </NativeSelect>
          </Labelled>
          <div className="col-span-2 flex items-center gap-3 md:col-span-4">
            <Button type="submit" disabled={saving || (fields.includes('asset') && !asset)}>
              {s.tx.save}
            </Button>
            {editing && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  reset();
                  onCancel();
                }}
              >
                {s.tx.cancel}
              </Button>
            )}
            {worth > 0 && <p className="text-sm text-muted-foreground tabular-nums">{s.tx.total(f.money(worth, ccy, 2))}</p>}
            {error && <Problem className="text-sm">{error}</Problem>}
            {done && (
              <p role="status" className="text-sm text-muted-foreground">
                {done}
              </p>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

// Pick-from-search: entries always carry a real id. Neither TEFAS nor BIST has a list here, so a code that could be
// either is offered as both.
function AssetPicker({ lang, s, value, onPick }: { lang: Lang; s: Strings; value: AssetView | null; onPick: (a: AssetView | null) => void }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<AssetView[]>([]);
  // US stocks need the person's own Alpaca keys. Without them a US ticker finds nothing, so the search says why.
  const [linked, setLinked] = useState<boolean | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [searches, setSearches] = useState(0);

  useEffect(() => {
    void api.alpaca().then((a) => setLinked(a.connected), () => setLinked(null));
  }, []);

  useEffect(() => {
    if (q.trim() === '') {
      setFound([]);
      return;
    }
    const id = setTimeout(() => void api.assets(q).then(setFound).catch(() => setFound([])), 150);
    return () => clearTimeout(id);
  }, [q, searches]);

  const code = q.trim().toUpperCase();
  const typed = (market: string, en: string, tr: string, shape: RegExp): AssetView[] =>
    shape.test(code) && !found.some((a) => a.id === `${market}:${code}`) ? [{ id: `${market}:${code}`, market, symbol: code, quote: 'TRY', names: { en, tr } }] : [];
  const options = [...found.slice(0, 8), ...typed('TEFAS', 'TEFAS fund', 'TEFAS fonu', /^[A-Z0-9]{3}$/), ...typed('BIST', 'BIST stock', 'BIST hissesi', /^[A-Z0-9]{3,6}$/)];

  const hint = (
    <>
      {s.connect.hint}{' '}
      <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={() => setConnecting(true)}>
        {s.connect.open}
      </button>
    </>
  );

  return (
    <div className="relative">
      <Input
        value={value ? `${value.symbol} · ${value.names[lang]}` : q}
        onChange={(e) => {
          onPick(null);
          setQ(value ? '' : e.target.value);
        }}
        placeholder={s.assets.placeholder}
      />
      {!value && options.length > 0 && !connecting && (
        <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-md border bg-popover text-sm text-popover-foreground shadow-md">
          {options.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                className="flex w-full items-baseline gap-2 px-3 py-1.5 text-left hover:bg-accent"
                onClick={() => {
                  onPick(a);
                  setQ('');
                }}
              >
                <span className="font-medium">{a.symbol}</span>
                <span className="truncate text-xs text-muted-foreground">{a.names[lang]}</span>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">{a.market}</span>
              </button>
            </li>
          ))}
          {linked === false && <li className="border-t px-3 py-2 text-xs text-muted-foreground">{hint}</li>}
        </ul>
      )}
      {!value && connecting && (
        <ConnectStocks
          s={s}
          onDone={() => {
            setLinked(true);
            setConnecting(false);
            // The stock list arrives a moment after the keys are accepted.
            for (const wait of [2000, 6000]) {
              setTimeout(() => setSearches((n) => n + 1), wait);
            }
          }}
        />
      )}
      {!value && !connecting && linked === false && options.length === 0 && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

// Takes the two keys, and keeps them only once Alpaca has accepted them.
function ConnectStocks({ s, onDone }: { s: Strings; onDone: () => void }) {
  const [id, setId] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function connect() {
    setBusy(true);
    setError('');
    try {
      await api.connectAlpaca({ id, secret });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div role="group" aria-label={s.connect.open} className="mt-2 flex flex-col gap-2 rounded-md border p-3">
      <p className="text-xs text-muted-foreground">
        {s.connect.how}{' '}
        <a href="https://alpaca.markets" target="_blank" rel="noreferrer" className="font-medium text-foreground underline underline-offset-2">
          {s.connect.site}
        </a>
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input aria-label={s.connect.id} placeholder={s.connect.id} value={id} onChange={(e) => setId(e.target.value)} autoComplete="off" spellCheck={false} />
        <Input aria-label={s.connect.secret} placeholder={s.connect.secret} type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" />
      </div>
      {error && <Problem className="text-xs">{error}</Problem>}
      <div>
        <Button type="button" size="sm" disabled={busy || id.trim() === '' || secret.trim() === ''} onClick={() => void connect()}>
          {busy ? s.connect.busy : s.connect.go}
        </Button>
      </div>
    </div>
  );
}
