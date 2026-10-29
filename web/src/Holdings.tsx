import { ChevronRight } from 'lucide-react';
import { Fragment } from 'react';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { Freshness, Signed } from './bits.tsx';
import { CASH_QUOTES, type Format } from './lib/format.ts';
import { detailIn, nameIn, type Lang, type Strings } from './lib/i18n.ts';
import { CLASSES, HOLDINGS, SOURCES, paidIn, returnsOf, tradesOf, valueIn, valueOf, type Display, type Holding, type Period } from './lib/sample.ts';

export type Show = 'try' | 'usd' | 'real';
const RETURNS: Show[] = ['try', 'usd', 'real'];

interface Props {
  lang: Lang;
  ccy: Display;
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

export function Holdings({ lang, ccy, s, f, period, show, onShow, open, onOpen }: Props) {
  const total = HOLDINGS.reduce((a, h) => a + valueOf(h), 0);

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>{s.holdings}</CardTitle>
        <CardAction className="md:hidden">
          <ToggleGroup type="single" size="sm" variant="outline" value={show} onValueChange={(v) => v && onShow(v as Show)} aria-label={s.show}>
            {RETURNS.map((k) => (
              <ToggleGroupItem key={k} value={k} className="px-3">
                {s.cols[k]}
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
                  {s.cols[k]}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {CLASSES.map((c) => {
              const list = HOLDINGS.filter((h) => h.cls === c);
              const v = list.reduce((a, h) => a + valueOf(h), 0);
              const shown = list.reduce((a, h) => a + valueIn(h, ccy), 0);
              return (
                <Fragment key={c}>
                  <TableRow className="bg-muted/50 hover:bg-muted/50">
                    <TableCell colSpan={9} className="py-2 pl-6 pr-6">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-xs font-medium">
                          {s.classes[c]}
                          <span className="ml-2 font-normal text-muted-foreground">{s.share(f.pct(v / total, false))}</span>
                        </span>
                        <span className="text-xs font-medium">{f.money(shown, ccy)}</span>
                      </div>
                    </TableCell>
                  </TableRow>
                  {list.map((h) => (
                    <Row key={h.id} h={h} isOpen={open === h.id} lang={lang} ccy={ccy} s={s} f={f} period={period} show={show} onOpen={onOpen} />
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

type RowProps = Omit<Props, 'onShow' | 'open'> & { h: Holding; isOpen: boolean };

function Row({ h, isOpen, lang, ccy, s, f, period, show, onOpen }: RowProps) {
    const r = returnsOf(h, period);
    const [bid, ask] = f.prices(h, ccy);
    const value = valueIn(h, ccy);
    const paid = paidIn(h, ccy);
    const trades = isOpen ? tradesOf(h, ccy) : [];
    // Only things bought from a dealer (gold, cash, stocks, crypto) have a buy/sell gap worth showing.
    const hasSpread = ask !== '—' && bid !== '—';
    const src = SOURCES.find((x) => x.id === h.source)!;
    const age =
      src.state === 'live' ? s.ago(src.age) : src.id === 'tefas' ? s.fundPrice : src.id === 'bist' || src.id === 'alpaca' ? s.lastClose : s.ago(src.age);
    const qty = s.unit(h, h.unit === 'cash' && h.quote !== 'TRY' ? f.money(h.qty, h.quote) : h.id === 'vadeli' ? '' : f.num(h.qty, h.qty % 1 ? 2 : 0));
    const quote = CASH_QUOTES[h.id] ?? [h.bid, h.ask];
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
                <div className="font-medium">{nameIn(lang, h)}</div>
                {detailIn(lang, h) && <div className="text-xs text-muted-foreground">{detailIn(lang, h)}</div>}
                {qty && <div className="text-xs text-muted-foreground lg:hidden">{qty}</div>}
                <Freshness state={src.state} label={age} className="mt-0.5" />
              </div>
            </div>
          </TableCell>
          <TableCell className="hidden text-right lg:table-cell">{qty}</TableCell>
          <TableCell className="hidden text-right text-muted-foreground md:table-cell">{bid}</TableCell>
          <TableCell className="text-right font-medium">{f.money(value, ccy)}</TableCell>
          {RETURNS.map((k) => (
            <TableCell key={k} className={cn(retClass(k, show), k === 'real' && 'pr-6')}>
              {h.id === 'try' && k === 'try' ? '—' : <Signed value={r[k]} text={f.pct(r[k])} />}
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
                    <Item label={s.detail.spread} value={f.pct(quote[1] / quote[0] - 1, false)} />
                  </>
                ) : (
                  <Item label={s.cols.price} value={bid} className="md:hidden" />
                )}
                <Item label={s.detail.paid} value={f.money(paid, ccy)} />
                <Item label={s.detail.now} value={f.money(value, ccy)} />
                <Item label={s.detail.gain} value={f.gain(value - paid, ccy)} />
                {h.cls !== 'deposit' && <Item label={s.detail.cost} value={f.cost(h)} />}
                <Item label={s.detail.bought} value={f.date(h.bought)} />
                <Item label={s.detail.source} value={`${nameIn(lang, src)} · ${s.ago(src.age)}`} className="col-span-2 sm:col-span-1 xl:col-span-2" />
              </dl>
              {trades.length > 0 && (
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
                      {trades.map((t) => (
                        <tr key={t.day + t.kind} className="border-b last:border-0">
                          <td className="py-1.5">{f.date(t.day)}</td>
                          <td className={cn('py-1.5', t.kind === 'sell' && 'text-muted-foreground')}>{s.detail.kinds[t.kind]}</td>
                          <td className="py-1.5 text-right">{h.unit === 'cash' && h.quote !== 'TRY' ? f.money(t.qty, h.quote) : f.num(t.qty, t.qty % 1 ? 2 : 0)}</td>
                          <td className="hidden py-1.5 text-right sm:table-cell">{f.cost(h, t.price)}</td>
                          <td className="py-1.5 text-right">{f.money(t.amount, ccy)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                {s.detail.paidNote}
                {hasSpread && ` ${s.detail.valuedAt}`}
              </p>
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
