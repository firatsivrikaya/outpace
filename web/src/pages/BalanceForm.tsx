import { useState, type FormEvent } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, NativeSelect } from '@/components/ui/input';
import { CCYS } from '../../../shared/view.ts';
import { EnterBy, Labelled, Problem, Submit } from '../bits.tsx';
import { api } from '../lib/api.ts';
import type { Format } from '../lib/format.ts';
import type { Strings } from '../lib/i18n.ts';
import { heldText, holdPreview, useHeldOn, usePriceOn, type Enter } from '../lib/price.ts';
import { useUnsaved } from '../lib/unsaved.ts';
import { FieldError, useSave } from '../lib/useSave.ts';

const NEW_FUND = 'new';

export function BalanceForm({ s, f, today, funds, onSet }: { s: Strings; f: Format; today: string; funds: { id: string; ticker: string }[]; onSet: () => void }) {
  const [what, setWhat] = useState('');
  const [by, setBy] = useState<Enter>('amount');
  const [code, setCode] = useState('');
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState(today);
  const { form, field, saving, error, wrong, done, run, reset } = useSave();
  useUnsaved(amount.trim() !== '');
  const [saves, setSaves] = useState(0);

  const isNew = what === NEW_FUND;
  const asset = isNew ? (/^[A-Z0-9]{3}$/.test(code) ? `TEFAS:${code}` : null) : funds.some((x) => x.id === what) ? what : null;
  const isFund = isNew || asset !== null;
  const price = usePriceOn(asset, day);
  const cash = CCYS.find((c) => c === what);
  const held = useHeldOn(isNew ? null : (asset ?? (cash && `CASH:${cash}`) ?? null), day, saves);
  const recorded = heldText(f, s, cash ?? 'TRY', held, price, isFund);
  const typed = f.parse(amount);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (what === '') {
        throw new FieldError('what', s.tx.balance.choose);
      }
      if (isNew && !asset) {
        throw new FieldError('code', s.tx.balance.badCode);
      }
      if (typed === null) {
        throw new FieldError('amount', s.update.badNumber);
      }
      if (!day) {
        throw new FieldError('day', s.update.pickDay);
      }
      if (isFund && price === null) {
        throw new FieldError('day', s.update.noPrice);
      }
      const held = asset ? { asset } : isFund ? {} : { ccy: what };
      const { entry } = await api.setBalance({ ...held, day, [isFund ? by : 'amount']: typed });
      setAmount('');
      setSaves((n) => n + 1);
      onSet();
      return entry ? s.tx.balance.done : s.tx.balance.same;
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{s.tx.balance.title}</CardTitle>
        <CardDescription>{s.tx.balance.note}</CardDescription>
      </CardHeader>
      <CardContent>
        <form ref={form} noValidate onSubmit={submit} onChange={reset} className={`grid items-start grid-cols-2 gap-3 ${isNew ? 'md:grid-cols-6' : isFund ? 'md:grid-cols-5' : 'md:grid-cols-4'}`}>
          <Labelled label={s.tx.fields.asset} wrong={wrong} of="what">
            <NativeSelect {...field('what')} value={what} onChange={(e) => setWhat(e.target.value)} required>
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
              <option value={NEW_FUND}>{s.tx.balance.newFund}</option>
            </NativeSelect>
          </Labelled>
          {isNew && (
            <Labelled label={s.tx.balance.code} wrong={wrong} of="code">
              <Input {...field('code')} autoComplete="off" spellCheck={false} value={code} maxLength={3} autoCapitalize="characters" onChange={(e) => setCode(e.target.value.toUpperCase())} required />
            </Labelled>
          )}
          {isFund && <EnterBy s={s} value={by} onChange={setBy} />}
          <Labelled label={s.tx.balance.amount} wrong={wrong} of="amount">
            <Input {...field('amount')} inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </Labelled>
          <Labelled label={s.detail.tradeCols.day} wrong={wrong} of="day">
            <Input {...field('day')} type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} required />
          </Labelled>
          <div className="pt-5">
            <Submit saving={saving} s={s} disabled={asset !== null && price === undefined}>
              {s.tx.balance.save}
            </Submit>
          </div>
          {recorded && <p className="col-span-full text-sm tabular-nums">{s.update.recorded(f.date(day), recorded)}</p>}
          {isFund && typed !== null && typed > 0 && price !== undefined && (
            <p className="col-span-full text-sm text-muted-foreground tabular-nums">{price === null ? s.update.noPrice : holdPreview(s, f, 'TRY', by, typed, price)}</p>
          )}
          {error && <Problem className="col-span-full text-sm">{error}</Problem>}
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
