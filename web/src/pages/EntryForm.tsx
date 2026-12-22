import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, NativeSelect } from '@/components/ui/input';
import { asCcy, CCYS, type AssetView, type Ccy, type EntryView, type HoldingView } from '../../../shared/view.ts';
import { AssetPicker } from '../AssetPicker.tsx';
import { Labelled, Problem, Submit } from '../bits.tsx';
import { api } from '../lib/api.ts';
import type { Format } from '../lib/format.ts';
import type { Lang, Strings } from '../lib/i18n.ts';
import { usePriceOn, useSellableOn } from '../lib/price.ts';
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
export const KINDS = Object.keys(FIELDS) as Kind[];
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
  // The edited entry's new id: an edit replaces the entry.
  onEdited: (id: string) => void;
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

export function EntryForm({ lang, s, f, today, held, editing, onCancel, onAdded, onEdited }: EntryFormProps) {
  const [kind, setKind] = useState<Kind>('buy');
  const [day, setDay] = useState(today);
  const [ccy, setCcy] = useState<Ccy>('TRY');
  const [values, setValues] = useState<Partial<Record<Field, string>>>({ funding: 'cash', from: 'USD', fee: '0', tax: '0' });
  const [asset, setAsset] = useState<AssetView | null>(null);
  const { saving, error, done, run, reset } = useSave();
  const top = useRef<HTMLDivElement>(null);
  // The field the last try to save stopped at.
  const [wrong, setWrong] = useState<Field | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const touched = () => {
    setWrong(null);
    reset();
  };
  const set = (k: Field, v: string) => {
    touched();
    setValues((x) => ({ ...x, [k]: v }));
  };
  const stopAt = (k: Field, message: string) => {
    setWrong(k);
    form.current?.querySelector<HTMLElement>(`[name="${k}"]`)?.focus();
    return new Error(message);
  };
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
    setWrong(null);
    top.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  }, [editing]);
  const fields = FIELDS[kind];
  const sellable = useSellableOn(kind === 'sell' && asset ? asset.id : null, day, editing?.id);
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
    setWrong(null);
    void run(async () => {
      const body: Record<string, unknown> = { kind, day, ccy };
      for (const k of fields) {
        if (k === 'asset') {
          if (!asset) {
            throw stopAt('asset', s.assets.choose);
          }
          body.asset = asset.id;
        } else if (NUMBERS.includes(k)) {
          const n = f.parse(values[k] ?? '');
          if (n === null) {
            throw stopAt(k, s.update.badNumber);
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
      if (editing) {
        const { id } = await api.editEntry(editing.id, body);
        onEdited(id);
        return '';
      }
      await api.addEntry(body);
      blank();
      onAdded();
      return s.tx.saved;
    });
  };

  return (
    <Card ref={top}>
      <CardHeader>
        <CardTitle>{editing ? s.tx.editTitle : s.tx.add}</CardTitle>
      </CardHeader>
      <CardContent>
        <form ref={form} onSubmit={submit} className="grid items-start grid-cols-2 gap-3 md:grid-cols-4">
          <Labelled label={s.detail.tradeCols.kind}>
            <NativeSelect value={kind} onChange={(e) => {
                touched();
                setKind(KINDS.find((k) => k === e.target.value) ?? kind);
              }}>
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
              <div key={k} className="col-span-2">
                <AssetPicker
                  lang={lang}
                  s={s}
                  value={asset}
                  invalid={wrong === 'asset'}
                  onPick={(a) => {
                    touched();
                    setAsset(a);
                    if (a) {
                      setCcy(a.quote);
                    }
                  }}
                />
              </div>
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
                <Input name={k} inputMode="decimal" autoComplete="off" aria-invalid={wrong === k || undefined} value={values[k] ?? ''} onChange={(e) => set(k, e.target.value)} required />
                {k === 'qty' && !!sellable && (
                  <button type="button" className="text-xs text-foreground underline underline-offset-2" onClick={() => set('qty', f.editable(sellable))}>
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
          <div className="col-span-2 flex flex-wrap items-center gap-3 md:col-span-4">
            <Submit saving={saving} s={s}>
              {s.tx.save}
            </Submit>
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
