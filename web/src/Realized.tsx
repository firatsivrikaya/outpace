import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import type { Ccy, SaleView, TradeView, View } from '../../shared/view.ts';
import { Signed } from './bits.tsx';
import { inAddress, setAddress } from './lib/address.ts';
import type { Format } from './lib/format.ts';
import type { Lang, Strings } from './lib/i18n.ts';

type Asset = View['realized']['assets'][number];

interface Props {
  realized: View['realized'];
  ccy: Ccy;
  lang: Lang;
  s: Strings;
  f: Format;
}

const FIRST = 10;

const money = (f: Format, v: number, ccy: Ccy) => <Signed value={v} text={f.gain(v, ccy)} />;

interface Sold {
  id: string;
  ticker: string;
  day: string;
  qty: number;
  price: number;
  total: number;
  cost: number;
  gain: number;
  pct: number | null;
}

type Key = Exclude<keyof Sold, 'id'>;
type Sort = { key: Key; down: boolean };

const PHONE_SORTS: { id: keyof Strings['realized']['sorts']; sort: Sort }[] = [
  { id: 'newest', sort: { key: 'day', down: true } },
  { id: 'oldest', sort: { key: 'day', down: false } },
  { id: 'gain', sort: { key: 'gain', down: true } },
  { id: 'loss', sort: { key: 'gain', down: false } },
  { id: 'asset', sort: { key: 'ticker', down: false } },
];

function sorted(rows: Sold[], { key, down }: Sort) {
  return [...rows].sort((a, b) => {
    const [x, y] = [a[key], b[key]];
    if (x === null || y === null) {
      return Number(x === null) - Number(y === null);
    }
    const order = x < y ? -1 : x > y ? 1 : 0;
    return down ? -order : order;
  });
}

function More({ total, all, setAll, s }: { total: number; all: boolean; setAll: (all: boolean) => void; s: Strings }) {
  if (total <= FIRST) {
    return null;
  }
  return (
    <div className="px-6">
      <Button variant="outline" size="sm" onClick={(e) => {
          setAll(!all);
          if (all) {
            e.currentTarget.parentElement?.previousElementSibling?.scrollIntoView({ block: 'start' });
          }
        }}>
        {all ? s.realized.showFewer : s.realized.showAll(total)}
      </Button>
    </div>
  );
}

function Figure({ label, on, onClick, children }: { label: string; on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn('cursor-pointer rounded-md px-2 py-1 text-left hover:bg-muted', on && 'bg-muted')}>
      <span className="block text-xs text-muted-foreground">{label}</span>
      {children}
    </button>
  );
}

function AssetMenu({ assets, only, setOnly, trigger, s }: { assets: Asset[]; only: string | null; setOnly: (id: string | null) => void; trigger: React.Ref<HTMLButtonElement>; s: Strings }) {
  const everything = 'everything';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button ref={trigger} variant="outline" size="sm">
          {assets.find((a) => a.id === only)?.ticker ?? s.realized.everything}
          <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">
        <DropdownMenuRadioGroup value={only ?? everything} onValueChange={(id) => setOnly(id === everything ? null : id)}>
          <DropdownMenuRadioItem value={everything}>{s.realized.everything}</DropdownMenuRadioItem>
          {[...assets].sort((a, b) => a.ticker.localeCompare(b.ticker)).map((a) => (
            <DropdownMenuRadioItem key={a.id} value={a.id}>
              {a.ticker}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Statement({ assets, year, ccy, s, f, open, menu }: { assets: Asset[]; year: string | null; ccy: Ccy; s: Strings; f: Format; open: (id: string) => void; menu: ReactNode }) {
  const [sort, setSort] = useState<Sort>({ key: 'day', down: true });
  const [all, setAll] = useState(false);
  const rows = sorted(
    assets.flatMap((a) =>
      a.sales
        .filter((x) => year === null || x.day.startsWith(year))
        .map((x): Sold => ({ id: a.id, ticker: a.ticker, day: x.day, qty: x.qty, price: x.price[ccy], total: x.proceeds[ccy], cost: x.cost[ccy], gain: x.gain[ccy], pct: x.cost[ccy] > 0 ? x.gain[ccy] / x.cost[ccy] : null })),
    ),
    sort,
  );
  const preset = PHONE_SORTS.find((p) => p.sort.key === sort.key && p.sort.down === sort.down);

  const head = (key: Key, label: string, className: string, end = true) => {
    const on = sort.key === key;
    const Arrow = !on ? ArrowUpDown : sort.down ? ArrowDown : ArrowUp;
    const arrow = <Arrow className={cn('size-3 shrink-0', !on && 'opacity-40 group-hover:opacity-100 group-focus-visible:opacity-100')} />;
    return (
      <TableHead className={className} aria-sort={on ? (sort.down ? 'descending' : 'ascending') : undefined}>
        <button type="button" className={cn('group inline-flex min-h-11 cursor-pointer items-center gap-1 md:min-h-6 pointer-coarse:min-w-11', end && 'justify-end')} onClick={() => setSort({ key, down: on ? !sort.down : key !== 'ticker' })}>
          {end && arrow}
          {label}
          {!end && arrow}
        </button>
      </TableHead>
    );
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-6">
        {menu}
        <div className="md:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" aria-label={s.realized.sort}>
                <ArrowUpDown />
                {preset ? s.realized.sorts[preset.id] : s.realized.sort}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuRadioGroup value={preset?.id ?? ''} onValueChange={(id) => setSort(PHONE_SORTS.find((p) => p.id === id)!.sort)}>
                {PHONE_SORTS.map((p) => (
                  <DropdownMenuRadioItem key={p.id} value={p.id}>
                    {s.realized.sorts[p.id]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <Table className="tabular-nums md:text-xs lg:text-sm">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {head('ticker', s.cols.asset, 'pl-6', false)}
            {head('day', s.realized.date, 'hidden md:table-cell', false)}
            {head('qty', s.cols.qty, 'hidden text-right md:table-cell')}
            {head('price', s.cols.price, 'hidden text-right md:table-cell')}
            {head('total', s.realized.proceeds, 'hidden text-right md:table-cell')}
            {head('cost', s.realized.cost, 'hidden text-right md:table-cell')}
            {head('gain', s.realized.gain, 'text-right')}
            {head('pct', s.realized.pct, 'pr-6 text-right')}
          </TableRow>
        </TableHeader>
        <TableBody>
          {(all ? rows : rows.slice(0, FIRST)).map((x, i) => (
            <TableRow key={`${x.id}${x.day}${i}`}>
              <TableCell className="pl-6 whitespace-normal">
                <button
                  type="button"
                  aria-label={s.realized.history(x.ticker)}
                  className="-my-2 inline-block cursor-pointer py-2 text-left font-medium underline pointer-coarse:min-w-11 pointer-coarse:py-3 decoration-muted-foreground/40 underline-offset-4 hover:decoration-foreground"
                  onClick={() => open(x.id)}
                >
                  {x.ticker}
                </button>
                <div className="text-xs text-muted-foreground md:hidden">{f.dayShort(x.day)}</div>
                <div className="text-xs text-muted-foreground md:hidden">
                  <span className="whitespace-nowrap">
                    {f.qty(x.qty)} × {f.price(x.price, ccy)}
                  </span>{' '}
                  <span className="whitespace-nowrap">= {f.money(x.total, ccy)}</span>
                </div>
              </TableCell>
              <TableCell className="hidden text-muted-foreground md:table-cell">{f.dayShort(x.day)}</TableCell>
              <TableCell className="hidden text-right md:table-cell">{f.qty(x.qty)}</TableCell>
              <TableCell className="hidden text-right md:table-cell">{f.price(x.price, ccy)}</TableCell>
              <TableCell className="hidden text-right md:table-cell">{f.money(x.total, ccy)}</TableCell>
              <TableCell className="hidden text-right md:table-cell">{f.money(x.cost, ccy)}</TableCell>
              <TableCell className="text-right">{money(f, x.gain, ccy)}</TableCell>
              <TableCell className="pr-6 text-right">
                <Signed value={x.gain} text={f.pct(x.pct)} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <More total={rows.length} all={all} setAll={setAll} s={s} />
    </>
  );
}

export function Ledger({ trades, sales: sold, ccy, s, f }: { trades: TradeView[]; sales: SaleView[]; ccy: Ccy; s: Strings; f: Format }) {
  const [all, setAll] = useState(false);
  const sales = new Map(sold.map((x) => [x.tradeId, x]));
  const rows = [...trades].reverse();
  return (
    <>
      <Table className="tabular-nums md:text-xs lg:text-sm">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-6">{s.realized.type}</TableHead>
            <TableHead className="hidden md:table-cell">{s.realized.date}</TableHead>
            <TableHead className="hidden text-right md:table-cell">{s.cols.qty}</TableHead>
            <TableHead className="hidden text-right md:table-cell">{s.cols.price}</TableHead>
            <TableHead className="hidden text-right md:table-cell">{s.realized.amount}</TableHead>
            <TableHead className="text-right">{s.realized.gain}</TableHead>
            <TableHead className="hidden text-right md:table-cell">{s.realized.pct}</TableHead>
            <TableHead className="pr-6 text-right">{s.realized.heldAfter}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(all ? rows : rows.slice(0, FIRST)).map((t) => {
            const sale = sales.get(t.id);
            const open = t.kind === 'buy' ? t.open : undefined;
            const openGain = open ? open.value[ccy] - open.cost[ccy] : 0;
            const pct = sale && sale.cost[ccy] > 0 ? sale.gain[ccy] / sale.cost[ccy] : null;
            const price = f.price(t.amount[ccy] / t.qty, ccy);
            return (
              <TableRow key={t.id}>
                <TableCell className="pl-6 whitespace-normal">
                  {t.fromBalance ? <div className="font-medium">{s.realized.balance}</div> : <div className={cn('font-medium', t.kind === 'buy' ? 'text-gain' : 'text-loss')}>{s.tx.kinds[t.kind]}</div>}
                  <div className="text-xs text-muted-foreground md:hidden">{f.dayShort(t.day)}</div>
                  <div className="text-xs text-muted-foreground md:hidden">
                    {f.qty(t.qty)} × <span className="whitespace-nowrap">{price}</span> <span className="whitespace-nowrap">= {f.money(t.amount[ccy], ccy)}</span>
                  </div>
                </TableCell>
                <TableCell className="hidden text-muted-foreground md:table-cell">{f.dayShort(t.day)}</TableCell>
                <TableCell className="hidden text-right md:table-cell">{f.qty(t.qty)}</TableCell>
                <TableCell className="hidden text-right md:table-cell">{price}</TableCell>
                <TableCell className="hidden text-right md:table-cell">{f.money(t.amount[ccy], ccy)}</TableCell>
                <TableCell className="text-right">
                  {sale ? (
                    money(f, sale.gain[ccy], ccy)
                  ) : open ? (
                    <span title={s.realized.stillHeld(f.qty(open.qty))}>{money(f, openGain, ccy)}</span>
                  ) : t.fromBalance && t.kind === 'sell' ? (
                    <span title={s.realized.notSold}>—</span>
                  ) : (
                    ''
                  )}
                </TableCell>
                <TableCell className="hidden text-right md:table-cell">
                  {sale ? <Signed value={sale.gain[ccy]} text={f.pct(pct)} /> : open && open.cost[ccy] > 0 ? <Signed value={openGain} text={f.pct(openGain / open.cost[ccy])} /> : ''}
                </TableCell>
                <TableCell className="pr-6 text-right">{f.qty(t.heldAfter)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <More total={rows.length} all={all} setAll={setAll} s={s} />
    </>
  );
}

function History({ asset, ccy, lang, s, f, heading, back }: { asset: Asset; ccy: Ccy; lang: Lang; s: Strings; f: Format; heading: React.Ref<HTMLHeadingElement>; back: ReactNode }) {
  const rows = [...asset.trades].reverse();
  const worth = (kind: 'buy' | 'sell') => asset.trades.reduce((sum, t) => (t.kind === kind ? sum + t.amount[ccy] : sum), 0);
  const figures: [string, ReactNode][] = [
    [s.realized.title, money(f, asset.sales.reduce((sum, x) => sum + x.gain[ccy], 0), ccy)],
    [s.realized.bought, f.money(worth('buy'), ccy)],
    [s.realized.sold, f.money(worth('sell'), ccy)],
    [s.realized.held, f.qty(rows[0].heldAfter)],
  ];
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3 px-6">
        <div className="min-w-0">
          <h3 ref={heading} tabIndex={-1} className="scroll-mt-20 font-semibold outline-none">
            {asset.ticker}
          </h3>
          <p className="text-xs text-muted-foreground">{asset.names[lang]}</p>
        </div>
        {back}
      </div>
      <dl className="flex flex-wrap gap-x-8 gap-y-2 px-6 tabular-nums">
        {figures.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-sm font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <Ledger trades={asset.trades} sales={asset.sales} ccy={ccy} s={s} f={f} />
    </>
  );
}

// What selling has already made, which the holdings above can't show once a position is gone.
function useFocusFollowsView(only: string | null) {
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);
  useEffect(() => {
    if (only !== null) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'start' });
      opened.current = true;
    } else if (opened.current) {
      trigger.current?.focus();
      opened.current = false;
    }
  }, [only]);
  return { heading, trigger };
}

export function Realized({ realized, ccy, lang, s, f }: Props) {
  const [only, setOnly] = useState(() => inAddress('sold'));
  const [year, setYear] = useState(() => inAddress('year'));
  useEffect(() => setAddress({ sold: only, year }), [only, year]);
  const { heading, trigger } = useFocusFollowsView(realized.assets.some((a) => a.id === only) ? only : null);

  if (realized.assets.length === 0) {
    return null;
  }
  const chosen = realized.assets.find((a) => a.id === only);
  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>{s.realized.title}</CardTitle>
        <CardDescription>{s.realized.note}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 px-0">
        {chosen ? (
          <History
            key={chosen.id}
            asset={chosen}
            ccy={ccy}
            lang={lang}
            s={s}
            f={f}
            heading={heading}
            back={
              <Button variant="outline" size="sm" onClick={() => setOnly(null)}>
                <ArrowLeft />
                {s.realized.everything}
              </Button>
            }
          />
        ) : (
          <>
            <div className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 tabular-nums">
              <Figure label={s.realized.total} on={year === null} onClick={() => setYear(null)}>
                <span className="block text-xl font-semibold tracking-tight">{money(f, realized.total[ccy], ccy)}</span>
              </Figure>
              {realized.byYear.map((y) => (
                <Figure key={y.year} label={y.year} on={year === y.year} onClick={() => setYear(y.year)}>
                  <span className="mt-1 block text-sm">{money(f, y.gain[ccy], ccy)}</span>
                </Figure>
              ))}
              <div className="px-2 py-1">
                <p className="text-xs text-muted-foreground">{s.realized.fees}</p>
                <p className="mt-1 text-sm">{money(f, -realized.fees[ccy] || 0, ccy)}</p>
              </div>
            </div>
            <Statement assets={realized.assets} year={year} ccy={ccy} s={s} f={f} open={setOnly} menu={<AssetMenu assets={realized.assets} only={only} setOnly={setOnly} trigger={trigger} s={s} />} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
