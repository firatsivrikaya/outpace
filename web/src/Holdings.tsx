import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import type { Ccy, ClassId, HoldingView, Order, Period, SourceView, View } from '../../shared/view.ts';
import { Freshness, Signed } from './bits.tsx';
import { api } from './lib/api.ts';
import type { Format } from './lib/format.ts';
import type { Lang, Strings } from './lib/i18n.ts';
import { moved, ordered } from './lib/order.ts';
import { UpdatePanel } from './UpdatePanel.tsx';

export type Show = 'ret' | 'real';
const RETURNS: Show[] = ['ret', 'real'];
const CLASSES: ClassId[] = ['gold', 'fx', 'fund', 'deposit', 'bist', 'crypto', 'us'];

interface Props {
  view: View;
  now: number;
  lang: Lang;
  ccy: Ccy;
  s: Strings;
  f: Format;
  period: Period;
  show: Show;
  onShow: (s: Show) => void;
  open: string;
  onOpen: (id: string) => void;
  onChanged: () => void;
}

// On a phone only the chosen return column shows; the others hide below the md breakpoint.
const retClass = (k: Show, show: Show, reordering = false) =>
  cn('text-right', (k !== show || reordering) && 'hidden md:table-cell', k === show && 'pr-6 md:pr-2', k === 'real' && 'md:pr-6');

export const minutesSince = (iso: string | null, now: number) => (iso === null ? null : (now - Date.parse(iso)) / 60_000);

// How old the prices are, which isn't how long ago the source was last asked: a source can answer with old prices.
export const sourceAge = (src: SourceView, now: number, s: Strings, f: Format) =>
  src.state !== 'live' && src.asOf ? s.priceOf(f.shortDate(src.asOf)) : src.fetchedAt && src.state === 'live' ? s.ago(minutesSince(src.fetchedAt, now)!) : s.state[src.state];

function MoveButtons({ up, down, label, s }: { up?: () => void; down?: () => void; label: string; s: Strings }) {
  return (
    <span className="inline-flex shrink-0" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Button variant="ghost" size="icon" className="size-8 md:size-7" disabled={!up} onClick={up} aria-label={s.reorder.up(label)}>
        <ArrowUp className="size-4" />
      </Button>
      <Button variant="ghost" size="icon" className="size-8 md:size-7" disabled={!down} onClick={down} aria-label={s.reorder.down(label)}>
        <ArrowDown className="size-4" />
      </Button>
    </span>
  );
}

export function Holdings({ view, now, lang, ccy, s, f, period, show, onShow, open, onOpen, onChanged }: Props) {
  const [order, setOrder] = useState<Order>(view.order);
  const [reordering, setReordering] = useState(false);
  useEffect(() => setOrder(view.order), [view.order]);

  const classes = ordered(
    CLASSES.filter((c) => view.holdings.some((h) => h.cls === c)),
    order.classes,
    (c) => c,
  );
  const inClass = (c: ClassId) => ordered(view.holdings.filter((h) => h.cls === c), order.holdings, (h) => h.id);
  const save = (next: Order) => {
    setOrder(next);
    if (!view.sample) {
      void api.setOrder(next);
    }
  };
  const moveClass = (c: ClassId, by: -1 | 1) => save({ ...order, classes: moved(classes, c, by) });
  // Saving every class's list together keeps the stored order complete whichever row moved.
  const moveHolding = (c: ClassId, id: string, by: -1 | 1) =>
    save({ ...order, holdings: classes.flatMap((x) => (x === c ? moved(inClass(x).map((h) => h.id), id, by) : inClass(x).map((h) => h.id))) });

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle className="max-[380px]:sr-only">{s.holdings}</CardTitle>
        <CardAction className="flex items-center gap-2">
          <ToggleGroup type="single" size="sm" variant="outline" value={show} onValueChange={(v) => v && onShow(v as Show)} aria-label={s.show} className="md:hidden">
            {RETURNS.map((k) => (
              <ToggleGroupItem key={k} value={k} className="px-2">
                {s.cols[k]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Button variant={reordering ? 'secondary' : 'outline'} size="sm" aria-pressed={reordering} aria-label={reordering ? s.reorder.done : s.reorder.start} onClick={() => setReordering(!reordering)}>
            <ArrowUpDown className="size-4 sm:hidden" />
            <span className={reordering ? '' : 'hidden sm:inline'}>{reordering ? s.reorder.done : s.reorder.start}</span>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="px-0">
        <Table className="tabular-nums">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-6">{s.cols.asset}</TableHead>
              <TableHead className={cn('text-right', reordering && 'pr-6 md:pr-2')}>{s.cols.value}</TableHead>
              {RETURNS.map((k) => (
                <TableHead key={k} className={retClass(k, show, reordering)}>
                  {k === 'ret' && period === 'all' ? s.cols.retTotal : s.cols[k]}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {classes.map((c, ci) => {
              const list = inClass(c);
              const share = list.reduce((a, h) => a + h.value[view.home], 0) / view.value[view.home];
              return (
                <Fragment key={c}>
                  <TableRow className="bg-muted/50 hover:bg-muted/50">
                    <TableCell className="py-2 pl-6 whitespace-normal">
                      <span className="text-xs font-medium">
                        {s.classes[c]}
                        <span className="ml-2 font-normal text-muted-foreground">{s.share(f.pct(share, false))}</span>
                      </span>
                    </TableCell>
                    <TableCell className={cn('py-2 text-right', reordering && 'pr-6 md:pr-2')}>
                      <span className="flex items-center justify-end gap-2">
                        <span className="text-xs font-medium">{f.money(list.reduce((a, h) => a + h.value[ccy], 0), ccy)}</span>
                        {reordering && (
                          <MoveButtons
                            s={s}
                            label={s.classes[c]}
                            up={ci > 0 ? () => moveClass(c, -1) : undefined}
                            down={ci < classes.length - 1 ? () => moveClass(c, 1) : undefined}
                          />
                        )}
                      </span>
                    </TableCell>
                    {RETURNS.map((k) => (
                      <TableCell key={k} className={retClass(k, show, reordering)} />
                    ))}
                  </TableRow>
                  {list.map((h, hi) => (
                    <Row
                      key={h.id}
                      reorder={
                        reordering
                          ? {
                              up: hi > 0 ? () => moveHolding(c, h.id, -1) : undefined,
                              down: hi < list.length - 1 ? () => moveHolding(c, h.id, 1) : undefined,
                            }
                          : undefined
                      }
                      h={h}
                      src={view.sources.find((x) => x.id === h.source)}
                      returns={view.periods[period].holdings[h.id]}
                      sincePurchase={view.periods.all.holdings[h.id]}
                      home={view.home}
                      isOpen={open === h.id}
                      now={now}
                      lang={lang}
                      ccy={ccy}
                      s={s}
                      f={f}
                      show={show}
                      onOpen={onOpen}
                      onChanged={onChanged}
                      today={view.today}
                      sample={view.sample}
                    />
                  ))}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

type RowProps = Pick<Props, 'now' | 'lang' | 'ccy' | 's' | 'f' | 'show' | 'onOpen' | 'onChanged'> & {
  today: string;
  sample: boolean;
  h: HoldingView;
  src: SourceView | undefined;
  returns: View['periods'][Period]['returns'];
  sincePurchase: View['periods'][Period]['returns'] | undefined;
  home: Ccy;
  isOpen: boolean;
  reorder?: { up?: () => void; down?: () => void };
};

function Row({ h, src, returns: r, sincePurchase, home, reorder, isOpen, now, lang, ccy, s, f, show, onOpen, onChanged, today, sample }: RowProps) {
  const [updating, setUpdating] = useState(false);
  const [notice, setNotice] = useState('');
  const cash = h.unit === 'cash' && h.cls !== 'deposit';
  // Foreign cash shows its pair rate; lira cash and deposits have no price to show.
  const [bid, ask] = h.pair
    ? [f.num(h.pair.bid, 2), f.num(h.pair.ask, 2)]
    : cash || h.cls === 'deposit'
      ? ['—', '—']
      : [f.price(h.bid[ccy], ccy), f.price(h.ask[ccy], ccy)];
  const spread = h.pair ? h.pair.ask / h.pair.bid - 1 : h.ask[home] / h.bid[home] - 1;
  // A buy/sell gap matters where a dealer or bank sets it. A stock's gap is too small to care about.
  const hasSpread = (h.cls === 'gold' || h.cls === 'fx') && bid !== '—' && spread > 0;
  const value = h.value[ccy];
  const ageLabel = src ? sourceAge(src, now, s, f) : '';
  const yearly = (ccy === 'USD' ? sincePurchase?.usd : sincePurchase?.home)?.perYear;
  const realYearly = (ccy === 'USD' ? sincePurchase?.realUsd : sincePurchase?.real)?.perYear;
  const qty = s.unit(h, cash && h.quote !== home ? f.money(h.qty, h.quote) : h.cls === 'deposit' ? '' : cash ? f.num(h.qty, 2) : f.qty(h.qty));
  const title = h.label ? h.label[lang] : h.ticker;
  const measured = (k: Show) => (k === 'ret' ? (ccy === 'USD' ? r.usd : r.home) : ccy === 'USD' ? r.realUsd : r.real);
  return (
    <>
      <TableRow
        tabIndex={0}
        aria-expanded={isOpen}
        data-state={isOpen ? 'selected' : undefined}
        className="cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        onClick={() => onOpen(h.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen(h.id);
          }
        }}
      >
        <TableCell className="pl-6 whitespace-normal">
          <div className="flex items-start gap-2">
            {reorder ? (
              <MoveButtons s={s} label={title} up={reorder.up} down={reorder.down} />
            ) : (
              <ChevronRight className={cn('mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-90')} />
            )}
            <div className="min-w-0">
              <div className="font-medium">{title}</div>
              {h.names[lang] && h.names[lang] !== title && <div className="text-xs text-muted-foreground">{h.names[lang]}</div>}
              {src && (src.state === 'stale' || src.state === 'failed') && <Freshness state={src.state} label={ageLabel} className="mt-0.5" />}
            </div>
          </div>
        </TableCell>
        <TableCell className={cn('text-right font-medium', reorder && 'pr-6 md:pr-2')}>{f.money(value, ccy)}</TableCell>
        {RETURNS.map((k) => (
          <TableCell key={k} className={retClass(k, show, !!reorder)}>
            {cash && h.quote === ccy && k === 'ret' ? '—' : <Signed value={measured(k).ret ?? 0} text={f.pct(measured(k).ret)} />}
          </TableCell>
        ))}
      </TableRow>
      {isOpen && (
        <TableRow className="hover:bg-transparent">
          <TableCell colSpan={9} className="px-6 pb-4 whitespace-normal">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3 xl:grid-cols-6">
              {qty && <Item label={s.cols.qty} value={qty} />}
              {hasSpread ? (
                <>
                  <Item label={s.cols.bid} value={bid} />
                  <Item label={s.cols.ask} value={ask} />
                  <Item label={s.detail.spread} value={f.pct(spread, false)} />
                </>
              ) : (
                bid !== '—' && <Item label={s.cols.price} value={h.priceEdit ? `${bid} · ${s.update.yours}` : bid} />
              )}
              {h.costBasis && <Item label={s.detail.paid} value={f.money(h.costBasis[ccy], ccy)} />}
              {h.costBasis && <Item label={s.detail.gain} value={f.gain(value - h.costBasis[ccy], ccy)} />}
              {h.avgCost && <Item label={s.detail.cost} value={f.price(h.avgCost.amount, h.avgCost.ccy)} />}
              {yearly !== null && yearly !== undefined && <Item label={s.chart.perYear} value={f.pct(yearly)} />}
              {realYearly !== null && realYearly !== undefined && <Item label={s.chart.realPerYear} value={f.pct(realYearly)} />}
              {h.firstBought && <Item label={s.detail.bought} value={f.date(h.firstBought)} />}
              {src && (
                <Item label={s.detail.source} value={`${src.names[lang]} · ${ageLabel}`} className="col-span-2 sm:col-span-1 xl:col-span-2" />
              )}
            </dl>
            {h.trades.length > 0 && (
              <div className="mt-4">
                <h3 className="text-xs font-medium text-muted-foreground">{s.detail.trades}</h3>
                <table className="mt-1.5 w-full text-sm">
                  <thead className="text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="py-1.5 text-left font-normal">{s.detail.tradeCols.day}</th>
                      <th className="py-1.5 text-left font-normal">{s.detail.tradeCols.kind}</th>
                      <th className="py-1.5 text-right font-normal">{s.detail.tradeCols.qty}</th>
                      <th className="hidden py-1.5 text-right font-normal sm:table-cell">{s.detail.tradeCols.price}</th>
                      <th className="py-1.5 text-right font-normal">{s.detail.tradeCols.amount}</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {h.trades.map((t) => (
                      <tr key={t.id} className="border-b last:border-0">
                        <td className="py-1.5">{f.date(t.day)}</td>
                        <td className={cn('py-1.5', t.kind === 'sell' && 'text-muted-foreground')}>{s.detail.kinds[t.kind]}</td>
                        <td className="py-1.5 text-right">{f.qty(t.qty)}</td>
                        <td className="hidden py-1.5 text-right sm:table-cell">{f.price(t.price, t.ccy)}</td>
                        <td className="py-1.5 text-right">{f.money(t.amount[ccy], ccy)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {hasSpread && <p className="mt-3 text-xs text-muted-foreground">{s.detail.valuedAt}</p>}
            {(cash || h.cls === 'fund') && !sample && !updating && (
              <div className="mt-3 flex items-center gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setNotice('');
                    setUpdating(true);
                  }}
                >
                  {s.update.open}
                </Button>
                {notice && (
                  <span role="status" className="text-sm text-muted-foreground">
                    {notice}
                  </span>
                )}
              </div>
            )}
            {updating && (
              <UpdatePanel
                h={h}
                today={today}
                s={s}
                f={f}
                onCancel={() => setUpdating(false)}
                onDone={(message) => {
                  setUpdating(false);
                  setNotice(message);
                  onChanged();
                }}
              />
            )}
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

function Item({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5">{value}</dd>
    </div>
  );
}
