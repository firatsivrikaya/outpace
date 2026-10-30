import { ChevronRight } from 'lucide-react';
import { Fragment } from 'react';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import type { Ccy, ClassId, HoldingView, Period, SourceView, View } from '../../shared/view.ts';
import { Freshness, Signed } from './bits.tsx';
import type { Format } from './lib/format.ts';
import type { Lang, Strings } from './lib/i18n.ts';

export type Show = 'home' | 'usd' | 'real';
const RETURNS: Show[] = ['home', 'usd', 'real'];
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
}

// On a phone only the chosen return column shows; the others hide below the md breakpoint.
const retClass = (k: Show, show: Show) => cn('text-right', k !== show && 'hidden md:table-cell');

export const minutesSince = (iso: string | null, now: number) => (iso === null ? null : (now - Date.parse(iso)) / 60_000);

export function Holdings({ view, now, lang, ccy, s, f, period, show, onShow, open, onOpen }: Props) {
  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>{s.holdings}</CardTitle>
        <CardAction className="md:hidden">
          <ToggleGroup type="single" size="sm" variant="outline" value={show} onValueChange={(v) => v && onShow(v as Show)} aria-label={s.show}>
            {RETURNS.map((k) => (
              <ToggleGroupItem key={k} value={k} className="px-3">
                {k === 'home' ? s.ccyCol(view.home) : s.cols[k]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </CardAction>
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-6">{s.cols.asset}</TableHead>
              <TableHead className="hidden text-right lg:table-cell">{s.cols.qty}</TableHead>
              <TableHead className="hidden text-right md:table-cell">{s.cols.price}</TableHead>
              <TableHead className="text-right">{s.cols.value}</TableHead>
              {RETURNS.map((k) => (
                <TableHead key={k} className={cn(retClass(k, show), k === 'real' && 'pr-6')}>
                  {k === 'home' ? s.ccyCol(view.home) : s.cols[k]}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {CLASSES.map((c) => {
              const list = view.holdings.filter((h) => h.cls === c);
              if (list.length === 0) {
                return null;
              }
              const share = list.reduce((a, h) => a + h.value[view.home], 0) / view.value[view.home];
              return (
                <Fragment key={c}>
                  <TableRow className="bg-muted/50 hover:bg-muted/50">
                    <TableCell colSpan={9} className="py-2 pl-6 pr-6">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-xs font-medium">
                          {s.classes[c]}
                          <span className="ml-2 font-normal text-muted-foreground">{s.share(f.pct(share, false))}</span>
                        </span>
                        <span className="text-xs font-medium">{f.money(list.reduce((a, h) => a + h.value[ccy], 0), ccy)}</span>
                      </div>
                    </TableCell>
                  </TableRow>
                  {list.map((h) => (
                    <Row
                      key={h.id}
                      h={h}
                      src={view.sources.find((x) => x.id === h.source)}
                      returns={view.periods[period].holdings[h.id]}
                      home={view.home}
                      isOpen={open === h.id}
                      now={now}
                      lang={lang}
                      ccy={ccy}
                      s={s}
                      f={f}
                      show={show}
                      onOpen={onOpen}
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

type RowProps = Pick<Props, 'now' | 'lang' | 'ccy' | 's' | 'f' | 'show' | 'onOpen'> & {
  h: HoldingView;
  src: SourceView | undefined;
  returns: View['periods'][Period]['returns'];
  home: Ccy;
  isOpen: boolean;
};

function Row({ h, src, returns: r, home, isOpen, now, lang, ccy, s, f, show, onOpen }: RowProps) {
  const cash = h.unit === 'cash' && h.cls !== 'deposit';
  // Foreign cash shows its pair rate; lira cash and deposits have no price to show.
  const [bid, ask] = h.pair
    ? [f.num(h.pair.bid, 2), f.num(h.pair.ask, 2)]
    : cash || h.cls === 'deposit'
      ? ['—', '—']
      : [f.price(h.bid[ccy], ccy), f.price(h.ask[ccy], ccy)];
  const spread = h.pair ? h.pair.ask / h.pair.bid - 1 : h.ask[home] / h.bid[home] - 1;
  // Only things bought from a dealer have a buy/sell gap worth showing; a fund has one price.
  const hasSpread = bid !== '—' && spread > 0;
  const value = h.value[ccy];
  const age = minutesSince(src?.fetchedAt ?? null, now);
  const ageLabel = !src ? '' : src.state === 'live' || !src.asOf ? (age === null ? '' : s.ago(age)) : s.priceOf(f.shortDate(src.asOf));
  const qty = s.unit(h, cash && h.quote !== home ? f.money(h.qty, h.quote) : h.cls === 'deposit' ? '' : f.num(h.qty, h.qty % 1 ? 2 : 0));
  const title = h.label ? h.label[lang] : h.ticker;
  return (
    <>
      <TableRow
        tabIndex={0}
        aria-expanded={isOpen}
        data-state={isOpen ? 'selected' : undefined}
        className="cursor-pointer"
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
            <ChevronRight className={cn('mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-90')} />
            <div className="min-w-0">
              <div className="font-medium">{title}</div>
              {h.names[lang] && h.names[lang] !== title && <div className="text-xs text-muted-foreground">{h.names[lang]}</div>}
              {qty && <div className="text-xs text-muted-foreground lg:hidden">{qty}</div>}
              {src && <Freshness state={src.state} label={ageLabel} className="mt-0.5" />}
            </div>
          </div>
        </TableCell>
        <TableCell className="hidden text-right lg:table-cell">{qty}</TableCell>
        <TableCell className="hidden text-right text-muted-foreground md:table-cell">{bid}</TableCell>
        <TableCell className="text-right font-medium">{f.money(value, ccy)}</TableCell>
        {RETURNS.map((k) => (
          <TableCell key={k} className={cn(retClass(k, show), k === 'real' && 'pr-6')}>
            {cash && h.quote === home && k === 'home' ? '—' : <Signed value={r[k].ret ?? 0} text={f.pct(r[k].ret)} />}
          </TableCell>
        ))}
      </TableRow>
      {isOpen && (
        <TableRow className="hover:bg-transparent">
          <TableCell colSpan={9} className="px-6 pb-4 whitespace-normal">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3 xl:grid-cols-6">
              {hasSpread ? (
                <>
                  <Item label={s.cols.bid} value={bid} />
                  <Item label={s.cols.ask} value={ask} />
                  <Item label={s.detail.spread} value={f.pct(spread, false)} />
                </>
              ) : (
                bid !== '—' && <Item label={s.cols.price} value={bid} className="md:hidden" />
              )}
              {h.costBasis && <Item label={s.detail.paid} value={f.money(h.costBasis[ccy], ccy)} />}
              <Item label={s.detail.now} value={f.money(value, ccy)} />
              {h.costBasis && <Item label={s.detail.gain} value={f.gain(value - h.costBasis[ccy], ccy)} />}
              {h.avgCost && <Item label={s.detail.cost} value={f.price(h.avgCost.amount, h.avgCost.ccy)} />}
              {h.firstBought && <Item label={s.detail.bought} value={f.date(h.firstBought)} />}
              {src && (
                <Item label={s.detail.source} value={`${src.names[lang]} · ${age === null ? '—' : s.ago(age)}`} className="col-span-2 sm:col-span-1 xl:col-span-2" />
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
                        <td className="py-1.5 text-right">{f.num(t.qty, t.qty % 1 ? 2 : 0)}</td>
                        <td className="hidden py-1.5 text-right sm:table-cell">{f.price(t.price, t.ccy)}</td>
                        <td className="py-1.5 text-right">{f.money(t.amount[ccy], ccy)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {(h.costBasis || hasSpread) && (
              <p className="mt-3 text-xs text-muted-foreground">
                {h.costBasis && s.detail.paidNote}
                {h.costBasis && hasSpread && ' '}
                {hasSpread && s.detail.valuedAt}
              </p>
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
