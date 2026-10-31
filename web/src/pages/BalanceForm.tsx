import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, NativeSelect } from '@/components/ui/input';
import { api } from '../lib/api.ts';
import type { Format } from '../lib/format.ts';
import type { Strings } from '../lib/i18n.ts';
import { holdPreview, usePriceOn, type Enter } from '../UpdatePanel.tsx';
import { CCYS, Labelled } from './Labelled.tsx';

export function BalanceForm({ s, f, today, funds, onSet }: { s: Strings; f: Format; today: string; funds: { id: string; ticker: string }[]; onSet: () => void }) {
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
