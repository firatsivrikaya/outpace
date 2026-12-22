import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from 'lucide-react';
import { Fragment, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { CLASSES, type Ccy, type ClassId, type HoldingView, type Order, type Period, type Returns, type SaleView, type SourceView, type View } from '../../shared/view.ts';
import { Ledger } from './Realized.tsx';
import { Freshness, Signed } from './bits.tsx';
import type { Format } from './lib/format.ts';
import type { Lang, Strings } from './lib/i18n.ts';
import { moved, ordered } from './lib/order.ts';
import { pick, SHOWS, type Show } from './lib/prefs.ts';
import { inflationMeasurable, returnsIn } from './lib/returns.ts';
import { UpdatePanel } from './UpdatePanel.tsx';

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
  open: string[];
  onOpen: (id: string) => void;
  onOrder: (order: Order) => void;
  onChanged: () => void;
}

// On a phone only the chosen return column shows; the others hide below the md breakpoint.
const retClass = (k: Show, show: Show, shows: readonly Show[], reordering = false) =>
  cn('text-right', (k !== show || reordering) && 'hidden md:table-cell', k === show && 'pr-6 md:pr-2', k === shows.at(-1) && 'md:pr-6');

const isCash = (h: HoldingView) => h.unit === 'cash' && h.cls !== 'deposit';

// Since purchase, P&L is the open lots against their cost. Over a period it is what the holding made in it.
function pnlOf(h: HoldingView, r: Returns, period: Period, ccy: Ccy) {
  if (period !== 'all') {
    return returnsIn(r, ccy).ret.gain;
  }
  return h.cost.kind === 'cash' ? null : h.value[ccy] - h.cost.basis[ccy];
}

export const minutesSince = (iso: string | null, now: number) => (iso === null ? null : (now - Date.parse(iso)) / 60_000);

// How old the prices are, which isn't how long ago the source was last asked: a source can answer with old prices.
export const sourceAge = (src: SourceView, now: number, s: Strings, f: Format) =>
  src.state !== 'live' && src.asOf ? s.priceOf(f.shortDate(src.asOf)) : src.fetchedAt && src.state === 'live' ? s.ago(minutesSince(src.fetchedAt, now)!) : s.state[src.state];

type Move = (() => void) | undefined;

export function MoveButtons({ up, down, label, s }: { up: Move; down: Move; label: string; s: Strings }) {
  return (
    <span className="inline-flex shrink-0" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Button variant="ghost" size="icon" className="size-8 md:size-7 pointer-coarse:size-11" disabled={!up} onClick={up} aria-label={s.reorder.up(label)}>
        <ArrowUp className="size-4" />
      </Button>
      <Button variant="ghost" size="icon" className="size-8 md:size-7 pointer-coarse:size-11" disabled={!down} onClick={down} aria-label={s.reorder.down(label)}>
        <ArrowDown className="size-4" />
      </Button>
    </span>
  );
}

export function Holdings({ view, now, lang, ccy, s, f, period, show, onShow, open, onOpen, onOrder, onChanged }: Props) {
  const { order } = view;
  const [reordering, setReordering] = useState(false);

  const costed = view.holdings.flatMap((h) => (h.cost.kind === 'cash' ? [] : [h.value[ccy] - h.cost.basis[ccy]]));
  const unrealized = costed.reduce((sum, gain) => sum + gain, 0);
  const { lastClose } = view.periods[period];
  const during = (label: string) => (period === 'all' ? label : `${label} · ${lastClose ? f.shortDate(lastClose) : s.periodsShort[period]}`);
  const shows: readonly Show[] = inflationMeasurable(period) ? SHOWS : ['ret'];
  const shown = shows.includes(show) ? show : 'ret';

  const classes = ordered(
    CLASSES.filter((c) => view.holdings.some((h) => h.cls === c)),
    order.classes,
    (c) => c,
  );
  const inClass = (c: ClassId) => ordered(view.holdings.filter((h) => h.cls === c), order.holdings, (h) => h.id);
  const moveClass = (c: ClassId, by: -1 | 1) => onOrder({ ...order, classes: moved(classes, c, by) });
  // Saving every class's list together keeps the stored order complete whichever row moved.
  const moveHolding = (c: ClassId, id: string, by: -1 | 1) =>
    onOrder({ ...order, holdings: classes.flatMap((x) => (x === c ? moved(inClass(x).map((h) => h.id), id, by) : inClass(x).map((h) => h.id))) });

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle className="max-[380px]:sr-only">{s.holdings}</CardTitle>
        <CardAction className="flex items-center gap-2">
          {/* Its column is hidden while reordering. */}
          {shows.length > 1 && !reordering && (
            <ToggleGroup type="single" size="sm" variant="outline" value={shown} onValueChange={(v) => v && onShow(pick(() => v).show)} aria-label={s.show} className="md:hidden">
              {shows.map((k) => (
                <ToggleGroupItem key={k} value={k} className="px-2">
                  {s.cols[k]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
          <Button variant={reordering ? 'secondary' : 'outline'} size="sm" aria-pressed={reordering} aria-label={reordering ? s.reorder.done : s.reorder.start} onClick={() => setReordering(!reordering)}>
            <ArrowUpDown className="size-4 sm:hidden" />
            <span className={reordering ? '' : 'hidden sm:inline'}>{reordering ? s.reorder.done : s.reorder.start}</span>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4 px-0">
        {costed.length > 0 && (
          <dl className="px-6 tabular-nums">
            <dt className="text-xs text-muted-foreground">{`${s.detail.gain} · ${s.periods.all}`}</dt>
            <dd className="text-xl font-semibold tracking-tight">
              <Signed value={unrealized} text={f.gain(unrealized, ccy)} />
            </dd>
            {period === 'all' && <dd className="mt-1 text-xs text-muted-foreground">{s.detail.heldOnly}</dd>}
          </dl>
        )}
        <Table className="tabular-nums">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-6">{s.cols.asset}</TableHead>
              <TableHead className={cn('text-right', reordering && 'pr-6 md:pr-2')}>{s.cols.value}</TableHead>
              <TableHead className="hidden text-right md:table-cell">{during(s.realized.gain)}</TableHead>
              {shows.map((k) => (
                <TableHead key={k} className={cn(retClass(k, shown, shows, reordering), 'max-md:whitespace-normal')}>
                  {k === 'ret' && period === 'all' ? s.cols.retTotal : during(s.cols[k])}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {classes.map((c, ci) => {
              const list = inClass(c);
              const share = list.reduce((a, h) => a + h.value[view.home], 0) / view.value[view.home];
              const gains = list.flatMap((h) => {
                const g = pnlOf(h, view.periods[period].holdings[h.id], period, ccy);
                return g === null ? [] : [g];
              });
              const gain = gains.length > 0 ? gains.reduce((a, g) => a + g, 0) : null;
              const grouped = view.periods[period].classes[c];
              const measured = grouped && returnsIn(grouped, ccy);
              return (
                <Fragment key={c}>
                  <TableRow className="bg-muted hover:bg-muted">
                    <TableCell className="py-3 pl-6 whitespace-normal">
                      <span className="font-semibold">
                        {s.classes[c]}
                        <span className="block text-xs font-normal text-muted-foreground md:ml-2 md:inline">{s.share(f.pct(share, false))}</span>
                      </span>
                    </TableCell>
                    <TableCell className={cn('py-3 text-right', reordering && 'pr-6 md:pr-2')}>
                      <span className="flex items-center justify-end gap-2">
                        <span className={cn('font-semibold', reordering && 'max-md:hidden')}>{f.money(list.reduce((a, h) => a + h.value[ccy], 0), ccy)}</span>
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
                    <TableCell className="hidden py-3 text-right font-semibold md:table-cell">{gain === null ? '—' : <Signed value={gain} text={f.gain(gain, ccy)} />}</TableCell>
                    {shows.map((k) => (
                      <TableCell key={k} className={cn(retClass(k, shown, shows, reordering), 'py-3 font-semibold')}>
                        {!measured || (k === 'ret' && list.every((h) => isCash(h) && h.quote === ccy)) ? '—' : <Signed value={measured[k].ret ?? 0} text={f.pct(measured[k].ret)} />}
                      </TableCell>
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
                      sales={view.realized.assets.find((a) => a.id === h.id)?.sales ?? []}
                      period={period}
                      home={view.home}
                      isOpen={open.includes(h.id)}
                      now={now}
                      lang={lang}
                      ccy={ccy}
                      s={s}
                      f={f}
                      show={shown}
                      shows={shows}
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
  shows: readonly Show[];
  today: string;
  sample: boolean;
  h: HoldingView;
  src: SourceView | undefined;
  returns: View['periods'][Period]['returns'];
  sincePurchase: View['periods'][Period]['returns'] | undefined;
  sales: SaleView[];
  period: Period;
  home: Ccy;
  isOpen: boolean;
  reorder: { up: Move; down: Move } | undefined;
};

function Row({ h, src, returns: r, sincePurchase, sales, period, home, reorder, isOpen, now, lang, ccy, s, f, show, shows, onOpen, onChanged, today, sample }: RowProps) {
  const [updating, setUpdating] = useState(false);
  const [notice, setNotice] = useState('');
  // The panel takes the button's place, so closing it gives the button the focus back.
  const [closed, setClosed] = useState(false);
  const cash = isCash(h);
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
  const qty = s.unit(h, cash && h.quote !== home ? f.money(h.qty, h.quote) : h.cls === 'deposit' ? '' : cash ? f.num(h.qty, 2) : f.qty(h.qty));
  const title = h.label ? h.label[lang] : h.ticker;
  const measured = returnsIn(r, ccy);
  const bought = sincePurchase && returnsIn(sincePurchase, ccy);
  const { cost } = h;
  const open = cost.kind === 'cash' ? null : value - cost.basis[ccy];
  const pnl = pnlOf(h, r, period, ccy);
  const results = (
    [
      [s.detail.gain, open],
      [s.cols.retTotal, bought?.ret.ret],
      [s.cols.real, bought?.real.ret],
      [s.chart.perYear, bought?.ret.perYear],
      [s.chart.realPerYear, bought?.real.perYear],
    ] as const
  ).filter((r): r is readonly [string, number] => typeof r[1] === 'number');
  return (
    <>
      <TableRow
        data-open={isOpen}
        className="cursor-pointer data-[open=true]:bg-muted/50"
        // The whole row opens under a mouse or a finger. The button in it is what a keyboard reaches.
        onClick={() => onOpen(h.id)}
      >
        <TableCell className={cn('pl-6 whitespace-normal', reorder && 'max-md:pl-2')}>
          <div className={cn('flex gap-2', reorder ? 'items-center' : 'items-start')}>
            {reorder ? (
              <MoveButtons s={s} label={title} up={reorder.up} down={reorder.down} />
            ) : (
              <ChevronRight className={cn('mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-90')} />
            )}
            <div className="min-w-0">
              <button
                type="button"
                aria-expanded={isOpen}
                translate="no"
                className="rounded-sm text-left font-medium pointer-coarse:-my-3 pointer-coarse:min-w-11 pointer-coarse:py-3"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen(h.id);
                }}
              >
                {title}
              </button>
              {h.names[lang] && h.names[lang] !== title && <div className={cn('text-xs text-muted-foreground', reorder && 'max-md:hidden')}>{h.names[lang]}</div>}
              {src && (src.state === 'stale' || src.state === 'failed') && <Freshness state={src.state} label={ageLabel} className="mt-0.5" />}
            </div>
          </div>
        </TableCell>
        <TableCell className={cn('text-right font-medium', reorder && 'pr-6 md:pr-2')}>{f.money(value, ccy)}</TableCell>
        <TableCell className="hidden text-right md:table-cell">{pnl === null ? '—' : <Signed value={pnl} text={f.gain(pnl, ccy)} />}</TableCell>
        {shows.map((k) => (
          <TableCell key={k} className={retClass(k, show, shows, !!reorder)}>
            {cash && h.quote === ccy && k === 'ret' ? '—' : <Signed value={measured[k].ret ?? 0} text={f.pct(measured[k].ret)} />}
          </TableCell>
        ))}
      </TableRow>
      {isOpen && (
        <TableRow className="hover:bg-transparent">
          <TableCell colSpan={9} className="max-w-0 px-6 pb-4 whitespace-normal">
            <section aria-label={results.length > 0 ? s.periods.all : undefined}>
              {results.length > 0 && (
                <>
                  <h3 className="mb-3 text-sm font-medium">{s.periods.all}</h3>
                  <dl className="mb-4 flex flex-wrap gap-x-8 gap-y-2 tabular-nums">
                    {results.map(([label, v], i) => (
                      <div key={label}>
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd className={cn('mt-0.5 font-medium', i === 0 && 'text-base')}>
                          <Signed value={v} text={i === 0 && open !== null ? f.gain(v, ccy) : f.pct(v)} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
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
                {cost.kind !== 'cash' && <Item label={s.detail.paid} value={f.money(cost.basis[ccy], ccy)} />}
                {cost.kind === 'position' && h.qty > 0 && <Item label={s.detail.cost} value={f.price(cost.basis[ccy] / h.qty, ccy)} />}
                {cost.kind !== 'cash' && <Item label={s.detail.bought} value={f.date(cost.firstBought)} />}
                {src && (
                  <Item label={s.detail.source} value={`${src.names[lang]} · ${ageLabel}`} className="col-span-2 sm:col-span-1" />
                )}
              </dl>
              {h.trades.length > 0 && (
                <div className="mt-4">
                  <h3 className="text-xs font-medium text-muted-foreground">{s.detail.trades}</h3>
                  <div className="-mx-6 mt-1.5">
                    <Ledger trades={h.trades} sales={sales} ccy={ccy} s={s} f={f} />
                  </div>
                </div>
              )}
              {hasSpread && <p className="mt-3 text-xs text-muted-foreground">{s.detail.valuedAt}</p>}
              {h.cls !== 'deposit' && !sample && !updating && (
                <div className="mt-3 flex items-center gap-3">
                  <Button
                    variant="outline"
                    size="sm"
                    autoFocus={closed}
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
                  onCancel={() => {
                    setClosed(true);
                    setUpdating(false);
                  }}
                  onDone={(message) => {
                    setClosed(true);
                    setUpdating(false);
                    setNotice(message);
                    onChanged();
                  }}
                />
              )}
            </section>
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
