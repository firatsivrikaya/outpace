import { Pencil, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { EntryView, HoldingView } from '../../../shared/view.ts';
import { Problem } from '../bits.tsx';
import { api } from '../lib/api.ts';
import { BalanceForm } from './BalanceForm.tsx';
import { EntryForm } from './EntryForm.tsx';
import type { Format } from '../lib/format.ts';
import type { Lang, Strings } from '../lib/i18n.ts';
import { useSave } from '../lib/useSave.ts';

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
  const [unread, setUnread] = useState(false);
  const { error, run, reset } = useSave<void>();
  const [editing, setEditing] = useState<EntryView | null>(null);
  const [form, setForm] = useState<'balance' | 'entry' | null>(null);

  const load = useCallback(() => {
    api
      .entries()
      .then((list) => {
        setEntries(list);
        setUnread(false);
      })
      .catch(() => setUnread(true))
      .finally(reset);
  }, [reset, s.down]);
  useEffect(load, [load]);

  // A new ledger has nothing to read yet, so the first thing to do is add something.
  const shownForm = form ?? (entries?.length === 0 ? 'entry' : null);
  const changed = () => {
    setForm(shownForm);
    load();
    onChange();
  };
  const remove = (e: EntryView) => {
    if (window.confirm(s.tx.confirmRemove)) {
      void run(async () => {
        await api.removeEntry(e.id);
        changed();
      });
    }
  };

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">{s.tx.title}</h1>
      <div className="flex flex-wrap gap-2">
        <Button variant={form === 'balance' ? 'secondary' : 'outline'} aria-expanded={form === 'balance'} onClick={() => setForm(form === 'balance' ? null : 'balance')}>
          {s.tx.balance.title}
        </Button>
        <Button variant={shownForm === 'entry' ? 'secondary' : 'outline'} aria-expanded={shownForm === 'entry'} onClick={() => setForm(shownForm === 'entry' ? null : 'entry')}>
          {s.tx.add}
        </Button>
      </div>
      {shownForm === 'balance' && <BalanceForm s={s} f={f} today={today} funds={funds} onSet={changed} />}
      {shownForm === 'entry' && <EntryForm lang={lang} s={s} f={f} today={today} held={held} editing={editing} onCancel={() => { setEditing(null); setForm(null); }} onAdded={() => { setEditing(null); changed(); }} />}
      <Card>
        <CardHeader>
          <CardTitle>{s.tx.all}</CardTitle>
          <CardDescription>{entries ? s.tx.count(entries.length) : ''}</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {(error || unread) && <Problem className="px-6 text-sm">{error || s.down}</Problem>}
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
                      <Button variant="ghost" size="icon" className="size-8 pointer-coarse:size-11" aria-label={s.tx.edit} onClick={() => {
                          setEditing(e);
                          setForm('entry');
                        }}>
                        <Pencil className="size-4 text-muted-foreground" />
                      </Button>
                      <Button variant="ghost" size="icon" className="size-8 pointer-coarse:size-11" aria-label={s.tx.remove} onClick={() => remove(e)}>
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

const symbolOf = (id: string | null) => id?.split(':')[1] ?? '';

function amountOf(e: EntryView) {
  switch (e.kind) {
    case 'buy':
    case 'sell':
      return e.qty * e.price;
    case 'convert':
      return e.bought;
    case 'dividend':
    case 'interest':
      return e.gross - e.tax;
    default:
      return e.amount;
  }
}

function describe(e: EntryView, f: Format, s: Strings) {
  switch (e.kind) {
    case 'buy':
    case 'sell':
      return `${symbolOf(e.asset)} · ${f.qty(e.qty)} × ${f.price(e.price, e.ccy)}`;
    case 'convert':
      return `${f.money(e.sold, e.from, 2)} → ${e.ccy}`;
    case 'dividend':
    case 'interest':
      return `${symbolOf(e.asset)}${e.tax ? ` · ${s.tx.fields.tax} ${f.money(e.tax, e.ccy, 2)}` : ''}`;
    case 'depositOpen':
      return `${f.pct(e.rate, false)} · ${s.tx.fields.matures} ${f.date(e.matures)}`;
    case 'fee':
      return symbolOf(e.asset);
    default:
      return '';
  }
}
