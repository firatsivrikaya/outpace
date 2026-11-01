import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { Ccy, View } from '../../shared/view.ts';
import { Signed } from './bits.tsx';
import type { Format } from './lib/format.ts';
import type { Strings } from './lib/i18n.ts';

interface Props {
  realized: View['realized'];
  ccy: Ccy;
  s: Strings;
  f: Format;
}

const FIRST = 10;

const money = (f: Format, v: number, ccy: Ccy) => <Signed value={v} text={f.gain(v, ccy)} />;

// What selling has already made, which the holdings above can't show once a position is gone.
export function Realized({ realized, ccy, s, f }: Props) {
  const [all, setAll] = useState(false);
  if (realized.assets.length === 0) {
    return null;
  }
  const rows = realized.assets.flatMap((a) => a.sales.map((x) => ({ ...x, id: a.id, ticker: a.ticker }))).sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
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
              <TableHead className="hidden lg:table-cell">{s.realized.date}</TableHead>
              <TableHead className="hidden text-right lg:table-cell">{s.cols.qty}</TableHead>
              <TableHead className="hidden text-right lg:table-cell">{s.cols.price}</TableHead>
              <TableHead className="hidden text-right lg:table-cell">{s.realized.proceeds}</TableHead>
              <TableHead className="hidden text-right lg:table-cell">{s.realized.cost}</TableHead>
              <TableHead className="text-right">{s.realized.gain}</TableHead>
              <TableHead className="pr-6 text-right">{s.realized.pct}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(all ? rows : rows.slice(0, FIRST)).map((x, i) => (
              <TableRow key={`${x.id}${x.day}${i}`} className="hover:bg-transparent">
                <TableCell className="pl-6 whitespace-normal">
                  <div className="font-medium">{x.ticker}</div>
                  <div className="text-xs text-muted-foreground lg:hidden">{f.date(x.day)}</div>
                  <div className="text-xs text-muted-foreground lg:hidden">
                    {f.qty(x.qty)} × {f.price(x.price[ccy], ccy)}
                  </div>
                </TableCell>
                <TableCell className="hidden text-muted-foreground lg:table-cell">{f.date(x.day)}</TableCell>
                <TableCell className="hidden text-right lg:table-cell">{f.qty(x.qty)}</TableCell>
                <TableCell className="hidden text-right lg:table-cell">{f.price(x.price[ccy], ccy)}</TableCell>
                <TableCell className="hidden text-right lg:table-cell">{f.money(x.proceeds[ccy], ccy)}</TableCell>
                <TableCell className="hidden text-right lg:table-cell">{f.money(x.cost[ccy], ccy)}</TableCell>
                <TableCell className="text-right">{money(f, x.gain[ccy], ccy)}</TableCell>
                <TableCell className="pr-6 text-right">
                  <Signed value={x.gain[ccy]} text={f.pct(x.cost[ccy] > 0 ? x.gain[ccy] / x.cost[ccy] : null)} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {rows.length > FIRST && !all && (
          <div className="px-6">
            <Button variant="outline" size="sm" onClick={() => setAll(true)}>
              {s.realized.showAll(rows.length)}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
