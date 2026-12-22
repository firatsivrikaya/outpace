import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { HoldingView } from '../../shared/view.ts';
import { EnterBy, Labelled, Problem, Submit } from './bits.tsx';
import { api } from './lib/api.ts';
import type { Format } from './lib/format.ts';
import type { Strings } from './lib/i18n.ts';
import { heldText, holdPreview, useHeldOn, usePriceOn, type Enter } from './lib/price.ts';
import { useUnsaved } from './lib/unsaved.ts';
import { FieldError, useSave } from './lib/useSave.ts';

type Mode = 'hold' | 'price';

interface Props {
  h: HoldingView;
  today: string;
  s: Strings;
  f: Format;
  onDone: (message: string) => void;
  onCancel: () => void;
}

// One place to bring a row in line with reality. Cash takes what you hold, a fund takes that or a price, and
// everything else takes a price, for a day its source got wrong or has nothing for.
export function UpdatePanel({ h, today, s, f, onDone, onCancel }: Props) {
  const isFund = h.cls === 'fund';
  const isCash = h.unit === 'cash';
  const [mode, setMode] = useState<Mode>(isFund || isCash ? 'hold' : 'price');
  const [by, setBy] = useState<Enter>('amount');
  const [day, setDay] = useState(today);
  const [value, setValue] = useState('');
  const { form, field, saving, error, wrong, run, reset } = useSave<void>();
  useUnsaved(value.trim() !== '');
  const price = usePriceOn(isCash ? null : h.id, day);
  const held = useHeldOn(h.id, day);
  const typed = f.parse(value);
  const ccy = h.quote;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (typed === null) {
        throw new FieldError('value', s.update.badNumber);
      }
      if (!day) {
        throw new FieldError('day', s.update.pickDay);
      }
      if (isFund && mode === 'hold' && price === null) {
        throw new FieldError('day', s.update.noPrice);
      }
      if (mode === 'price') {
        await api.setPrice({ asset: h.id, day, price: typed });
        onDone(s.update.corrected);
        return;
      }
      const target = isFund ? { asset: h.id, [by]: typed } : { ccy, amount: typed };
      const { entry } = await api.setBalance({ ...target, day });
      onDone(entry ? s.tx.balance.done : s.tx.balance.same);
    });
  };

  const preview =
    typed === null || typed < 0 || (typed === 0 && mode === 'price') || isCash
      ? ''
      : price === null
        ? mode === 'price'
          ? s.update.firstPrice
          : s.update.noPrice
        : price === undefined
          ? ''
          : mode === 'price'
            ? s.update.previewPrice(f.date(day), f.price(price, ccy), f.price(typed, ccy))
            : holdPreview(s, f, ccy, by, typed, price);

  // What saving replaces, so the new number can be checked against it.
  const recorded = mode === 'price' ? (typeof price === 'number' ? f.price(price, ccy) : '') : heldText(f, s, ccy, held, price, isFund);

  return (
    <div
      className="mt-4 space-y-3 border-t pt-4"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          onCancel();
        }
      }}
    >
      {isFund && (
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={mode}
          onValueChange={(v) => {
            if (v) {
              setMode(v === 'price' ? 'price' : 'hold');
              setValue('');
              reset();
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
      <form ref={form} noValidate onSubmit={submit} onChange={reset} className="space-y-3">
        <div className="grid max-w-2xl items-start grid-cols-2 gap-3 sm:grid-cols-3">
          <Labelled label={s.detail.tradeCols.day} wrong={wrong} of="day">
            <Input {...field('day')} type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} required />
          </Labelled>
          {isFund && mode === 'hold' && <EnterBy s={s} value={by} onChange={setBy} />}
          <Labelled label={mode === 'price' ? s.update.newPrice : s.tx.balance.amount} className="col-span-2 sm:col-span-1" wrong={wrong} of="value">
            <Input {...field('value')} inputMode="decimal" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} required autoFocus={matchMedia('(pointer: fine)').matches} />
          </Labelled>
        </div>
        {/* Holds its line while the answer is on its way, and takes none when there is nothing to say. */}
        {(recorded || price === undefined) && <p className="min-h-5 text-sm tabular-nums">{recorded && s.update.recorded(f.date(day), recorded)}</p>}
        <p aria-live="polite" className="text-sm text-muted-foreground tabular-nums empty:hidden">
          {preview}
        </p>
        <p className="text-xs text-muted-foreground">{mode === 'price' ? s.update.note : s.update.noteHold}</p>
        {error && <Problem className="text-sm">{error}</Problem>}
        <div className="flex gap-2">
          <Submit saving={saving} s={s} size="sm" disabled={isFund && mode === 'hold' && price === undefined}>
            {s.tx.save}
          </Submit>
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
                      onDone(s.update.undone);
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
