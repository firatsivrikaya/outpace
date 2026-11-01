import { ChevronRight } from 'lucide-react';
import { Fragment, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import type { Ccy, View } from '../../shared/view.ts';
import { Signed } from './bits.tsx';
import type { Format } from './lib/format.ts';
import type { Lang, Strings } from './lib/i18n.ts';

interface Props {
  realized: View['realized'];
  ccy: Ccy;
  lang: Lang;
  s: Strings;
  f: Format;
}

const money = (f: Format, v: number, ccy: Ccy) => <Signed value={v} text={f.gain(v, ccy)} />;

// What selling has already made, which the holdings above can't show once a position is gone.
export function Realized({ realized, ccy, lang, s, f }: Props) {
  const [open, setOpen] = useState('');
  if (realized.assets.length === 0) {
    return null;
  }
  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>{s.realized.title}</CardTitle>
        <CardDescription>{s.realized.note}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 px-0">
        <dl className="flex flex-wrap gap-x-8 gap-y-2 px-6 tabular-nums">
          <div>
            <dt className="text-xs text-muted-foreground">{s.realized.total}</dt>
            <dd className="text-xl font-semibold tracking-tight">{money(f, realized.total[ccy], ccy)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">{s.realized.fees}</dt>
            <dd className="mt-1 text-sm">{money(f, -realized.fees[ccy], ccy)}</dd>
          </div>
          {realized.byYear.map((y) => (
            <div key={y.year}>
              <dt className="text-xs text-muted-foreground">{y.year}</dt>
              <dd className="mt-1 text-sm">{money(f, y.gain[ccy], ccy)}</dd>
            </div>
          ))}
        </dl>
        <Table className="tabular-nums">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-6">{s.cols.asset}</TableHead>
              <TableHead className="hidden sm:table-cell">{s.realized.date}</TableHead>
              <TableHead className="hidden text-right sm:table-cell">{s.cols.qty}</TableHead>
              <TableHead className="hidden text-right sm:table-cell">{s.cols.price}</TableHead>
              <TableHead className="text-right">{s.realized.gain}</TableHead>
              <TableHead className="pr-6 text-right">{s.realized.pct}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {realized.assets.map((a) => {
              const isOpen = open === a.id;
              return (
                <Fragment key={a.id}>
                  <TableRow
                    tabIndex={0}
                    aria-expanded={isOpen}
                    data-state={isOpen ? 'selected' : undefined}
                    className="cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                    onClick={() => setOpen(isOpen ? '' : a.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setOpen(isOpen ? '' : a.id);
                      }
                    }}
                  >
                    <TableCell className="pl-6 whitespace-normal">
                      <div className="flex items-start gap-2">
                        <ChevronRight className={cn('mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-90')} />
                        <div className="min-w-0">
                          <div className="font-medium">{a.ticker}</div>
                          <div className="text-xs text-muted-foreground">{s.realized.count(a.sales.length)}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell" colSpan={3} />
                    <TableCell className="text-right">{money(f, a.gain[ccy], ccy)}</TableCell>
                    <TableCell className="pr-6 text-right">
                      <Signed value={a.gain[ccy]} text={f.pct(a.cost[ccy] > 0 ? a.gain[ccy] / a.cost[ccy] : null)} />
                    </TableCell>
                  </TableRow>
                  {isOpen &&
                    a.sales.map((x, i) => (
                      <TableRow key={`${x.day}${i}`} className="hover:bg-transparent">
                        <TableCell className="pl-6 text-xs text-muted-foreground sm:pl-12">
                          <span className="block sm:hidden">{f.date(x.day)}</span>
                          <span className="block sm:hidden">
                            {f.qty(x.qty)} × {f.price(x.price[ccy], ccy)}
                          </span>
                        </TableCell>
                        <TableCell className="hidden text-xs text-muted-foreground sm:table-cell">{f.date(x.day)}</TableCell>
                        <TableCell className="hidden text-right text-xs sm:table-cell">{f.qty(x.qty)}</TableCell>
                        <TableCell className="hidden text-right text-xs sm:table-cell">{f.price(x.price[ccy], ccy)}</TableCell>
                        <TableCell className="text-right text-xs">{money(f, x.gain[ccy], ccy)}</TableCell>
                        <TableCell className="pr-6 text-right text-xs">
                          <Signed value={x.gain[ccy]} text={f.pct(x.cost[ccy] > 0 ? x.gain[ccy] / x.cost[ccy] : null)} />
                        </TableCell>
                      </TableRow>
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
