import { Pencil, Trash2 } from 'lucide-react';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, NativeSelect } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { EntryView, HoldingView } from '../../../shared/view.ts';
import { cn } from '@/lib/utils';
import { Problem } from '../bits.tsx';
import { api } from '../lib/api.ts';
import { BalanceForm } from './BalanceForm.tsx';
import { EntryForm, KINDS } from './EntryForm.tsx';
import { inAddress, setAddress } from '../lib/address.ts';
import { find, type Wanted } from '../lib/find.ts';
import type { Format } from '../lib/format.ts';
import type { Lang, Strings } from '../lib/i18n.ts';
import { useGuard } from '../lib/unsaved.ts';
import { messageOf } from '../lib/useSave.ts';

const PART = 50;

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
  const [editing, setEditing] = useState<EntryView | null>(null);
  const guard = useGuard();
  const [wanted, setWanted] = useState<Wanted>(() => ({ text: inAddress('q') ?? '', kind: KINDS.find((k) => k === inAddress('type')) ?? '' }));
  // A long list is drawn a screen or two ahead of the reader, not all at once.
  const [drawn, setDrawn] = useState(PART);
  const more = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setAddress({ q: wanted.text.trim(), type: wanted.kind });
    setDrawn(PART);
  }, [wanted]);
  // Entries removed on this visit. They stay in their places, each with its Undo, until the list is read again.
  const [gone, setGone] = useState<string[]>([]);
  // The one being removed or brought back, and what happened to the last one touched, said on its own row.
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ id: string; text: string; failed: boolean } | null>(null);
  // The row to go back to, once it's there.
  const [back, setBack] = useState<string | null>(null);
  const table = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState<'balance' | 'entry' | null>(null);

  const load = useCallback(
    () =>
      api.entries().then(
        (list) => {
          setEntries(list);
          setGone([]);
          setUnread(false);
        },
        () => setUnread(true),
      ),
    [],
  );
  useEffect(() => void load(), [load]);

  // What the last render showed, for finding a row that isn't drawn yet.
  const order = useRef<string[]>([]);
  useEffect(() => {
    const place = back ? order.current.indexOf(back) : -1;
    if (place >= drawn) {
      setDrawn(place + PART);
      return;
    }
    const row = back && table.current?.querySelector(`[data-entry="${CSS.escape(back)}"]`);
    if (row) {
      row.scrollIntoView({ block: 'center' });
      row.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
      setBack(null);
    }
  }, [back, entries, drawn]);

  // A new ledger has nothing to read yet, so the first thing to do is add something.
  const shownForm = form ?? (entries?.length === 0 ? 'entry' : null);
  const changed = () => {
    setNote(null);
    setForm(shownForm);
    void load();
    onChange();
  };
  // Closing an edit goes back to the row it came from, however far down the list that is.
  const leave = (id: string) => {
    setEditing(null);
    setForm(null);
    setBack(id);
  };
  const edited = async (id: string) => {
    await load();
    setNote({ id, text: s.tx.changed, failed: false });
    leave(id);
    onChange();
  };
  const touch = async (e: EntryView, action: () => Promise<unknown>, after: () => void) => {
    setBusy(e.id);
    setNote(null);
    try {
      await action();
      after();
      onChange();
    } catch (err) {
      setNote({ id: e.id, text: messageOf(err), failed: true });
    }
    setBusy(null);
  };
  const remove = (e: EntryView) =>
    void touch(e, () => api.removeEntry(e.id), () => {
      setGone((ids) => [...ids, e.id]);
      if (editing?.id === e.id) {
        setEditing(null);
        setForm(null);
      }
    });
  const restore = (e: EntryView) =>
    void touch(e, () => api.restoreEntry(e.id), () => {
      setGone((ids) => ids.filter((id) => id !== e.id));
      setBack(e.id);
    });
  const listed = entries ?? [];
  const kept = listed.filter((e) => !gone.includes(e.id));
  const names = new Map(held.map((h) => [h.id, h.names[lang]]));
  const shown = find(listed, wanted, names, s, f);
  order.current = shown.map((e) => e.id);
  const rest = shown.length > drawn;
  useEffect(() => {
    if (!rest || !more.current) {
      return;
    }
    const watch = new IntersectionObserver(([seen]) => seen.isIntersecting && setDrawn((n) => n + PART), { rootMargin: '1200px' });
    watch.observe(more.current);
    return () => watch.disconnect();
  }, [rest, drawn]);
  const searching = wanted.text.trim() !== '' || wanted.kind !== '';
  const kinds = KINDS.filter((k) => k === wanted.kind || listed.some((e) => e.kind === k));

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">{s.tx.title}</h1>
      <div className="flex flex-wrap gap-2">
        <Button variant={form === 'balance' ? 'secondary' : 'outline'} aria-expanded={form === 'balance'} onClick={() => guard(() => setForm(form === 'balance' ? null : 'balance'))}>
          {s.tx.balance.title}
        </Button>
        <Button variant={shownForm === 'entry' ? 'secondary' : 'outline'} aria-expanded={shownForm === 'entry'} onClick={() => guard(() => {
            setEditing(null);
            setForm(shownForm === 'entry' ? null : 'entry');
          })}>
          {s.tx.add}
        </Button>
      </div>
      {shownForm === 'balance' && <BalanceForm s={s} f={f} today={today} funds={funds} onSet={changed} />}
      {shownForm === 'entry' && <EntryForm lang={lang} s={s} f={f} today={today} held={held} editing={editing} onCancel={() => editing && leave(editing.id)} onAdded={changed} onEdited={(id) => void edited(id)} />}
      <Card>
        <CardHeader>
          <CardTitle>{s.tx.all}</CardTitle>
          <CardDescription>{entries ? (searching ? s.tx.found(shown.filter((e) => !gone.includes(e.id)).length, kept.length) : s.tx.count(kept.length)) : ''}</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {unread && <Problem className="px-6 text-sm">{s.down}</Problem>}
          {!entries && !unread && <p className="px-6 text-sm text-muted-foreground">{s.tx.loading}</p>}
          {listed.length > 0 && (
            <div className="flex flex-wrap gap-2 px-6 pb-4">
              <Input type="search" name="q" autoComplete="off" spellCheck={false} className="min-w-48 flex-1 sm:max-w-xs" value={wanted.text} onChange={(e) => setWanted({ ...wanted, text: e.target.value })} placeholder={s.tx.search} aria-label={s.tx.search} />
              <NativeSelect name="type" className="w-auto" value={wanted.kind} onChange={(e) => setWanted({ ...wanted, kind: KINDS.find((k) => k === e.target.value) ?? '' })} aria-label={s.detail.tradeCols.kind}>
                <option value="">{s.tx.anyKind}</option>
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {s.tx.kinds[k]}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
          {listed.length > 0 && shown.length === 0 && (
            <div className="flex flex-wrap items-center gap-3 px-6 text-sm text-muted-foreground">
              <p role="status">{s.tx.noneFound}</p>
              <Button variant="outline" size="sm" onClick={() => setWanted({ text: '', kind: '' })}>
                {s.tx.clearSearch}
              </Button>
            </div>
          )}
          {entries && listed.length === 0 && <p className="px-6 text-sm text-muted-foreground">{s.tx.empty}</p>}
          {shown.length > 0 && (
            <div ref={table}>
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
                  {shown.slice(0, drawn).map((e) => {
                    const removed = gone.includes(e.id);
                    const said = note?.id === e.id ? note : null;
                    return (
                      <Fragment key={e.id}>
                        <TableRow data-entry={e.id} className={cn(said && 'border-b-0', removed && 'text-muted-foreground [&>td:not(:last-child)]:line-through')}>
                          <TableCell className="pl-6 whitespace-normal sm:whitespace-nowrap">
                            <span className="sm:hidden">{f.dayShort(e.day)}</span>
                            <span className="max-sm:hidden">{f.date(e.day)}</span>
                            <div className="text-xs text-muted-foreground sm:hidden">
                              {s.tx.kinds[e.kind]}
                              {describe(e, f, s) && ` · ${describe(e, f, s)}`}
                            </div>
                          </TableCell>
                          <TableCell className="hidden sm:table-cell">{s.tx.kinds[e.kind]}</TableCell>
                          <TableCell className="hidden whitespace-normal text-muted-foreground sm:table-cell">{describe(e, f, s)}</TableCell>
                          <TableCell className="text-right whitespace-nowrap tabular-nums">{f.money(amountOf(e), e.ccy, 2)}</TableCell>
                          <TableCell className="hidden text-muted-foreground sm:table-cell">{BROKERS.has(e.broker) ? s.tx.brokers[e.broker as keyof Strings['tx']['brokers']] : e.broker}</TableCell>
                          <TableCell className="pr-4 text-right whitespace-nowrap sm:pr-6">
                            {removed ? (
                              <>
                                <span role="status" className="sr-only">
                                  {s.tx.removed}
                                </span>
                                {/* Focused, because the button that was pressed is gone. */}
                                <Button variant="outline" size="sm" autoFocus disabled={busy === e.id} onClick={() => restore(e)}>
                                  {s.tx.undo}
                                </Button>
                              </>
                            ) : (
                              <>
                                <Button variant="ghost" size="icon" className="size-8 pointer-coarse:size-11" aria-label={s.tx.edit} title={s.tx.edit} onClick={() => {
                                    guard(() => {
                                      setNote(null);
                                      setEditing(e);
                                      setForm('entry');
                                    });
                                  }}>
                                  <Pencil className="size-4 text-muted-foreground" />
                                </Button>
                                <Button variant="ghost" size="icon" className="size-8 pointer-coarse:size-11" aria-label={s.tx.remove} title={s.tx.remove} disabled={busy === e.id} onClick={() => remove(e)}>
                                  <Trash2 className="size-4 text-muted-foreground" />
                                </Button>
                              </>
                            )}
                          </TableCell>
                        </TableRow>
                        {said && (
                          <TableRow className="hover:bg-transparent">
                            <TableCell colSpan={6} className="px-6 pt-0 pb-3 whitespace-normal">
                              {said.failed ? (
                                <Problem className="text-sm">{said.text}</Problem>
                              ) : (
                                <p role="status" className="text-sm text-muted-foreground">
                                  {said.text}
                                </p>
                              )}
                            </TableCell>
                          </TableRow>
                        )}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
              {rest && <div ref={more} aria-hidden className="h-px" />}
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

// What the app itself records as the broker. Anything else is a broker's own name.
const BROKERS = new Set(['manual', 'balance']);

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
