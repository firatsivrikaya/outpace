import { Pencil, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, NativeSelect } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { AssetView, EntryView, HoldingView } from '../../../shared/view.ts';
import { api } from '../lib/api.ts';
import { holdPreview, usePriceOn, type Enter } from '../UpdatePanel.tsx';
import type { Format } from '../lib/format.ts';
import type { Lang, Strings } from '../lib/i18n.ts';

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
const CCYS = ['TRY', 'USD', 'EUR'];

interface Props {
  lang: Lang;
  s: Strings;
  f: Format;
  today: string;
  held: HoldingView[];
  onChange: () => void;
}

export function Transactions({ lang, s, f, today, held, onChange }: Props) {
  // Funds take a balance as cash does.
  const funds = held.filter((h) => h.cls === 'fund').map((h) => ({ id: h.id, ticker: h.ticker }));
  const [entries, setEntries] = useState<EntryView[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<EntryView | null>(null);

  const load = useCallback(() => {
    api
      .entries()
      .then((list) => {
        setEntries(list);
        setError('');
      })
      .catch(() => setError(s.down));
  }, [s.down]);
  useEffect(load, [load]);

  const changed = () => {
    load();
    onChange();
  };
  const remove = async (e: EntryView) => {
    if (window.confirm(s.tx.confirmRemove)) {
      try {
        await api.removeEntry(e.id);
        changed();
      } catch (err) {
        setError((err as Error).message);
      }
    }
  };

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">{s.tx.title}</h1>
      <BalanceForm s={s} f={f} today={today} funds={funds} onSet={changed} />
      <EntryForm lang={lang} s={s} f={f} today={today} held={held} editing={editing} onCancel={() => setEditing(null)} onAdded={() => { setEditing(null); changed(); }} />
      <Card>
        <CardHeader>
          <CardTitle>{s.tx.all}</CardTitle>
          <CardDescription>{entries ? s.tx.count(entries.length) : ''}</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {error && <p className="px-6 text-sm text-loss">{error}</p>}
          {entries?.length === 0 && <p className="px-6 text-sm text-muted-foreground">{s.tx.empty}</p>}
          {entries && entries.length > 0 && (
            <Table className="tabular-nums">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-6">{s.detail.tradeCols.day}</TableHead>
                  <TableHead className="hidden sm:table-cell">{s.detail.tradeCols.kind}</TableHead>
                  <TableHead className="hidden sm:table-cell">{s.tx.what}</TableHead>
                  <TableHead className="text-right">{s.detail.tradeCols.amount}</TableHead>
                  <TableHead className="hidden sm:table-cell">{s.tx.broker}</TableHead>
                  <TableHead className="pr-4 sm:pr-6">
                    <span className="sr-only">{s.tx.remove}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="pl-6 whitespace-normal sm:whitespace-nowrap">
                      {f.date(e.day)}
                      <div className="text-xs text-muted-foreground sm:hidden">
                        {s.tx.kinds[e.kind]}
                        {describe(e, f, s) && ` · ${describe(e, f, s)}`}
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">{s.tx.kinds[e.kind]}</TableCell>
                    <TableCell className="hidden whitespace-normal text-muted-foreground sm:table-cell">{describe(e, f, s)}</TableCell>
                    <TableCell className="text-right whitespace-nowrap tabular-nums">{f.money(amountOf(e), e.ccy, 2)}</TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">{e.broker}</TableCell>
                    <TableCell className="pr-4 text-right whitespace-nowrap sm:pr-6">
                      <Button variant="ghost" size="icon" className="size-8" aria-label={s.tx.edit} onClick={() => setEditing(e)}>
                        <Pencil className="size-4 text-muted-foreground" />
                      </Button>
                      <Button variant="ghost" size="icon" className="size-8" aria-label={s.tx.remove} onClick={() => void remove(e)}>
                        <Trash2 className="size-4 text-muted-foreground" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

const symbolOf = (id: string | null | undefined) => id?.split(':')[1] ?? '';

function amountOf(e: EntryView) {
  switch (e.kind) {
    case 'buy':
    case 'sell':
      return (e.qty ?? 0) * (e.price ?? 0);
    case 'convert':
      return e.bought ?? 0;
    case 'dividend':
    case 'interest':
      return (e.gross ?? 0) - (e.tax ?? 0);
    default:
      return e.amount ?? 0;
  }
}

function describe(e: EntryView, f: Format, s: Strings) {
  switch (e.kind) {
    case 'buy':
    case 'sell':
      return `${symbolOf(e.asset)} · ${f.qty(e.qty ?? 0)} × ${f.price(e.price ?? 0, e.ccy)}`;
    case 'convert':
      return `${f.money(e.sold ?? 0, e.from ?? e.ccy, 2)} → ${e.ccy}`;
    case 'dividend':
    case 'interest':
      return `${symbolOf(e.asset)}${e.tax ? ` · ${s.tx.fields.tax} ${f.money(e.tax, e.ccy, 2)}` : ''}`;
    case 'depositOpen':
      return `${f.pct(e.rate ?? 0, false)} · ${s.tx.fields.matures} ${f.date(e.matures ?? e.day)}`;
    default:
      return symbolOf(e.asset);
  }
}

function BalanceForm({ s, f, today, funds, onSet }: { s: Strings; f: Format; today: string; funds: { id: string; ticker: string }[]; onSet: () => void }) {
  const [what, setWhat] = useState('');
  const [by, setBy] = useState<Enter>('amount');
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState(today);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [saving, setSaving] = useState(false);

  const isFund = funds.some((x) => x.id === what);
  const price = usePriceOn(isFund ? what : null, day);
  const typed = f.parse(amount);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (typed === null) {
      setError(s.update.badNumber);
      return;
    }
    setSaving(true);
    setError('');
    setDone('');
    try {
      const held = isFund ? { asset: what } : { ccy: what };
      const { entry } = await api.setBalance({ ...held, day, [isFund ? by : 'amount']: typed });
      setDone(entry ? s.tx.balance.done : s.tx.balance.same);
      setAmount('');
      onSet();
    } catch (err) {
      setError((err as Error).message);
    }
    setSaving(false);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{s.tx.balance.title}</CardTitle>
        <CardDescription>{s.tx.balance.note}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={(e) => void submit(e)} className={`grid grid-cols-2 gap-3 ${isFund ? 'md:grid-cols-5' : 'md:grid-cols-4'}`}>
          <Labelled label={s.tx.fields.asset}>
            <NativeSelect value={what} onChange={(e) => setWhat(e.target.value)} required>
              <option value="" disabled>
                {s.tx.balance.pick}
              </option>
              {funds.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.ticker}
                </option>
              ))}
              {CCYS.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </NativeSelect>
          </Labelled>
          {isFund && (
            <Labelled label={s.tx.balance.by}>
              <NativeSelect value={by} onChange={(e) => setBy(e.target.value as Enter)}>
                <option value="amount">{s.tx.fields.amount}</option>
                <option value="units">{s.tx.fields.qty}</option>
              </NativeSelect>
            </Labelled>
          )}
          <Labelled label={s.tx.balance.amount}>
            <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </Labelled>
          <Labelled label={s.detail.tradeCols.day}>
            <Input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} required />
          </Labelled>
          <div className="flex items-end">
            <Button type="submit" variant="outline" disabled={saving}>
              {s.tx.balance.save}
            </Button>
          </div>
          {isFund && typed !== null && typed > 0 && price !== undefined && (
            <p className="col-span-full text-sm text-muted-foreground tabular-nums">{price === null ? s.update.noPrice : holdPreview(s, f, 'TRY', by, typed, price)}</p>
          )}
          {error && <p className="col-span-full text-sm text-loss">{error}</p>}
          {done && (
            <p role="status" className="col-span-full text-sm text-muted-foreground">
              {done}
            </p>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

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

// The form's text for an entry, with a deposit's rate and tax back in percent.
function valuesOf(e: EntryView) {
  const percent = (v: number | undefined) => (v === undefined ? undefined : String(Number((v * 100).toFixed(6))));
  const text = (v: number | undefined) => (v === undefined ? undefined : String(v));
  return {
    funding: e.funding ?? 'cash',
    from: e.from ?? 'USD',
    qty: text(e.qty),
    price: text(e.price),
    fee: text(e.fee) ?? '0',
    amount: text(e.amount),
    sold: text(e.sold),
    bought: text(e.bought),
    gross: text(e.gross),
    tax: (e.kind === 'depositOpen' ? percent(e.tax) : text(e.tax)) ?? '0',
    rate: percent(e.rate),
    matures: e.matures,
  };
}

function EntryForm({ lang, s, f, today, held, editing, onCancel, onAdded }: EntryFormProps) {
  const [kind, setKind] = useState<Kind>('buy');
  const [day, setDay] = useState(today);
  const [ccy, setCcy] = useState('TRY');
  const [values, setValues] = useState<Partial<Record<Field, string>>>({ funding: 'cash', from: 'USD', fee: '0', tax: '0' });
  const [asset, setAsset] = useState<AssetView | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [saving, setSaving] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const set = (k: Field, v: string) => setValues((x) => ({ ...x, [k]: v }));
  const blank = () => {
    setValues((x) => ({ funding: x.funding, from: x.from, fee: '0', tax: '0' }));
    setAsset(null);
  };

  useEffect(() => {
    setError('');
    if (!editing) {
      // Leaving an edit must not carry its date or settings into the next entry.
      setKind('buy');
      setDay(today);
      setCcy('TRY');
      setValues({ funding: 'cash', from: 'USD', fee: '0', tax: '0' });
      setAsset(null);
      return;
    }
    setDone('');
    setKind(editing.kind);
    setDay(editing.day);
    setCcy(editing.ccy);
    setValues(valuesOf(editing));
    const id = editing.asset ?? '';
    const [market, symbol] = id.split(':');
    const h = held.find((x) => x.id === id);
    setAsset(id ? { id, market, symbol, quote: editing.ccy, names: h?.names ?? { en: symbol, tr: symbol } } : null);
    top.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [editing]);
  const fields = FIELDS[kind];
  const holding = held.find((h) => h.id === asset?.id);
  const worth = fields.includes('price') ? (f.parse(values.qty ?? '') ?? 0) * (f.parse(values.price ?? '') ?? 0) : 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body: Record<string, unknown> = { kind, day, ccy };
    for (const k of fields) {
      if (k === 'asset') {
        body.asset = asset?.id;
      } else if (NUMBERS.includes(k)) {
        const n = f.parse(values[k] ?? '');
        if (n === null) {
          setError(s.update.badNumber);
          return;
        }
        body[k] = n;
      } else {
        body[k] = values[k];
      }
    }
    setSaving(true);
    setError('');
    setDone('');
    // A deposit's rate and tax are typed as percentages.
    if (kind === 'depositOpen') {
      body.rate = Number(body.rate) / 100;
      body.tax = Number(body.tax) / 100;
    }
    if (kind === 'fee') {
      body.asset = editing?.asset ?? null;
    }
    try {
      await (editing ? api.editEntry(editing.id, body) : api.addEntry(body));
      blank();
      setDone(editing ? s.tx.changed : s.tx.saved);
      onAdded();
    } catch (err) {
      setError((err as Error).message);
    }
    setSaving(false);
  };

  return (
    <Card ref={top}>
      <CardHeader>
        <CardTitle>{editing ? s.tx.editTitle : s.tx.add}</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={(e) => void submit(e)} className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Labelled label={s.detail.tradeCols.kind}>
            <NativeSelect value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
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
          <Labelled label={s.tx.fields.ccy}>
            <NativeSelect value={ccy} onChange={(e) => setCcy(e.target.value)}>
              {CCYS.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </NativeSelect>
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
                      // Something already held starts from its latest price, which the user can overwrite.
                      const price = held.find((h) => h.id === a.id)?.bid[a.quote];
                      if (price && !values.price) {
                        set('price', String(Number(price.toFixed(6))));
                      }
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
                  <button type="button" className="text-xs text-foreground underline underline-offset-2" onClick={() => set('qty', String(holding.qty + (editing?.kind === 'sell' && editing.asset === holding.id ? (editing.qty ?? 0) : 0)))}>
                    {s.tx.sellAll}
                  </button>
                )}
              </Labelled>
            ),
          )}
          <div className="col-span-2 flex items-center gap-3 md:col-span-4">
            <Button type="submit" disabled={saving || (fields.includes('asset') && !asset)}>
              {s.tx.save}
            </Button>
            {editing && (
              <Button type="button" variant="ghost" onClick={onCancel}>
                {s.tx.cancel}
              </Button>
            )}
            {worth > 0 && <p className="text-sm text-muted-foreground tabular-nums">{s.tx.total(f.money(worth, ccy, 2))}</p>}
            {error && <p className="text-sm text-loss">{error}</p>}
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

function Labelled({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block space-y-1 text-xs text-muted-foreground ${className ?? ''}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

// Pick-from-search: entries always carry a real id. Neither TEFAS nor BIST has a list here, so a code that could be
// either is offered as both.
function AssetPicker({ lang, s, value, onPick }: { lang: Lang; s: Strings; value: AssetView | null; onPick: (a: AssetView | null) => void }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<AssetView[]>([]);

  useEffect(() => {
    if (q.trim() === '') {
      setFound([]);
      return;
    }
    const id = setTimeout(() => void api.assets(q).then(setFound).catch(() => setFound([])), 150);
    return () => clearTimeout(id);
  }, [q]);

  const code = q.trim().toUpperCase();
  const typed = (market: string, en: string, tr: string, shape: RegExp): AssetView[] =>
    shape.test(code) && !found.some((a) => a.id === `${market}:${code}`) ? [{ id: `${market}:${code}`, market, symbol: code, quote: 'TRY', names: { en, tr } }] : [];
  const options = [...found.slice(0, 8), ...typed('TEFAS', 'TEFAS fund', 'TEFAS fonu', /^[A-Z0-9]{3}$/), ...typed('BIST', 'BIST stock', 'BIST hissesi', /^[A-Z0-9]{3,6}$/)];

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
      {!value && options.length > 0 && (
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
        </ul>
      )}
    </div>
  );
}
