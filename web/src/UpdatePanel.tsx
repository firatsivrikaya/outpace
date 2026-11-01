import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { HoldingView } from '../../shared/view.ts';
import { api } from './lib/api.ts';
import type { Format } from './lib/format.ts';
import type { Strings } from './lib/i18n.ts';

type Mode = 'hold' | 'price';
export type Enter = 'amount' | 'units';

// A fund's price on a day, null when there's none yet, and undefined while it loads.
export function usePriceOn(asset: string | null, day: string, changed = 0) {
  const [price, setPrice] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    if (!asset || !day) {
      setPrice(undefined);
      return;
    }
    let current = true;
    setPrice(undefined);
    api
      .priceOn(asset, day)
      .then((r) => current && setPrice(r.price))
      .catch(() => current && setPrice(null));
    return () => {
      current = false;
    };
  }, [asset, day, changed]);
  return price;
}

// What a balance will come to, in words, before it's saved.
export function holdPreview(s: Strings, f: Format, ccy: string, by: Enter, typed: number, price: number) {
  return by === 'units' ? s.update.previewUnits(f.qty(typed), f.price(price, ccy), f.money(typed * price, ccy, 2)) : s.update.previewAmount(f.money(typed, ccy, 2), f.price(price, ccy), f.num(typed / price, 2));
}

interface Props {
  h: HoldingView;
  today: string;
  s: Strings;
  f: Format;
  onDone: (message: string) => void;
  onCancel: () => void;
}

// One place to bring a fund or cash row in line with reality.
export function UpdatePanel({ h, today, s, f, onDone, onCancel }: Props) {
  const isFund = h.cls === 'fund';
  const [mode, setMode] = useState<Mode>('hold');
  const [by, setBy] = useState<Enter>('amount');
  const [day, setDay] = useState(today);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const price = usePriceOn(isFund ? h.id : null, day);
  const typed = f.parse(value);
  const ccy = h.quote;

  const run = async (save: () => Promise<string>) => {
    setSaving(true);
    setError('');
    try {
      onDone(await save());
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (typed === null) {
      setError(s.update.badNumber);
      return;
    }
    void run(async () => {
      if (mode === 'price') {
        await api.setPrice({ asset: h.id, day, price: typed });
        return s.update.corrected;
      }
      const target = isFund ? { asset: h.id, [by]: typed } : { ccy, amount: typed };
      const { entry } = await api.setBalance({ ...target, day });
      return entry ? s.tx.balance.done : s.tx.balance.same;
    });
  };

  const preview =
    typed === null || typed < 0 || (typed === 0 && mode === 'price') || !isFund
      ? ''
      : price === null
        ? s.update.noPrice
        : price === undefined
          ? ''
          : mode === 'price'
            ? s.update.previewPrice(f.date(day), f.price(price, ccy), f.price(typed, ccy))
            : holdPreview(s, f, ccy, by, typed, price);

  return (
    <div className="mt-4 space-y-3 border-t pt-4">
      {isFund && (
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={mode}
          onValueChange={(v) => {
            if (v) {
              setMode(v as Mode);
              setValue('');
              setError('');
            }
          }}
          aria-label={s.update.open}
        >
          <ToggleGroupItem value="hold" className="px-3">
            {s.update.hold}
          </ToggleGroupItem>
          <ToggleGroupItem value="price" className="px-3">
            {s.update.price}
          </ToggleGroupItem>
        </ToggleGroup>
      )}
      <form onSubmit={submit} className="space-y-3">
        <div className="grid max-w-2xl grid-cols-2 gap-3 sm:grid-cols-3">
          <label className="block space-y-1 text-xs text-muted-foreground">
            <span>{s.detail.tradeCols.day}</span>
            <Input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} required />
          </label>
          {isFund && mode === 'hold' && (
            <label className="block space-y-1 text-xs text-muted-foreground">
              <span>{s.tx.balance.by}</span>
              <NativeSelect value={by} onChange={(e) => setBy(e.target.value as Enter)}>
                <option value="amount">{s.tx.fields.amount}</option>
                <option value="units">{s.tx.fields.qty}</option>
              </NativeSelect>
            </label>
          )}
          <label className="col-span-2 block space-y-1 text-xs text-muted-foreground sm:col-span-1">
            <span>{mode === 'price' ? s.update.newPrice : s.tx.balance.amount}</span>
            <Input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} required autoFocus />
          </label>
        </div>
        <p aria-live="polite" className="min-h-5 text-sm text-muted-foreground tabular-nums">
          {preview}
        </p>
        <p className="text-xs text-muted-foreground">{mode === 'price' ? s.update.note : s.update.noteHold}</p>
        {error && <p className="text-sm text-loss">{error}</p>}
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={saving || (isFund && mode === 'hold' && price === null)}>
            {s.tx.save}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            {s.update.cancel}
          </Button>
        </div>
      </form>
      {h.priceEdits && h.priceEdits.length > 0 && (
        <div>
          <h3 className="text-xs font-medium text-muted-foreground">{s.update.corrections}</h3>
          <ul className="mt-1 divide-y text-sm tabular-nums">
            {h.priceEdits.map((e) => (
              <li key={e.day} className="flex items-center justify-between gap-3 py-1">
                <span>
                  {f.date(e.day)} · {f.price(e.price, ccy)}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  onClick={() =>
                    void run(async () => {
                      await api.clearPrice(h.id, e.day);
                      return s.update.undone;
                    })
                  }
                >
                  {s.update.undo}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
