import { Monitor, Moon, Sun, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { PERIODS, type Ccy, type Period, type View } from '../../shared/view.ts';
import { Holdings, minutesSince, type Show } from './Holdings.tsx';
import { Freshness, Signed } from './bits.tsx';
import { formatter, type Format } from './lib/format.ts';
import { STRINGS, type Lang } from './lib/i18n.ts';
import { useView } from './lib/useView.ts';
import { Assets } from './pages/Assets.tsx';
import { Import } from './pages/Import.tsx';
import { Transactions } from './pages/Transactions.tsx';

type Theme = 'system' | 'light' | 'dark';

function useTheme(initial: Theme) {
  const [theme, setTheme] = useState<Theme>(initial);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && media.matches));
    apply();
    try {
      if (theme === 'system') {
        localStorage.removeItem('theme');
      } else {
        localStorage.setItem('theme', theme);
      }
    } catch {}
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
  return [theme, setTheme] as const;
}

const PAGES = ['/', '/transactions', '/assets', '/import'];

function usePage() {
  const [path, setPath] = useState(PAGES.includes(location.pathname) ? location.pathname : '/');
  useEffect(() => {
    const back = () => setPath(location.pathname);
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, []);
  const go = (to: string) => {
    history.pushState(null, '', to + location.search);
    setPath(to);
    scrollTo(0, 0);
  };
  return [path, go] as const;
}

const params = new URLSearchParams(location.search);
const pick = <T extends string>(key: string, options: readonly T[], fallback: T) =>
  options.find((o) => o === params.get(key)) ?? fallback;

function savedTheme(): Theme {
  try {
    return pick('theme', ['light', 'dark', 'system'] as const, (localStorage.getItem('theme') as Theme | null) ?? 'system');
  } catch {
    return 'system';
  }
}

export function App() {
  const [lang, setLang] = useState<Lang>(pick('lang', ['en', 'tr'] as const, 'en'));
  const [period, setPeriod] = useState<Period>(pick('period', PERIODS, 'all'));
  const [show, setShow] = useState<Show>(pick('show', ['home', 'usd', 'real'] as const, 'home'));
  // The view decides which currencies exist; a choice it doesn't offer falls back to home.
  const [chosen, setCcy] = useState<Ccy | null>(params.get('ccy'));
  const [open, setOpen] = useState(params.get('open') ?? '');
  const [theme, setTheme] = useTheme(savedTheme());
  const s = STRINGS[lang];
  const f = useMemo(() => formatter(lang), [lang]);
  const { view, down, now, reload } = useView();
  const [page, go] = usePage();

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = `${s.brand} · ${s.title}`;
  }, [lang, s]);

  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;

  return (
    <div className="min-h-dvh pb-20 md:pb-0">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4 sm:px-6">
          <span className="font-semibold tracking-tight">{s.brand}</span>
          <nav className="fixed inset-x-0 bottom-0 z-20 flex justify-around border-t bg-background px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:static md:justify-start md:gap-1 md:border-0 md:bg-transparent md:p-0">
            {s.nav.map((n, i) => (
              <Button
                key={n}
                variant={PAGES[i] === page ? 'secondary' : 'ghost'}
                size="sm"
                className="text-xs md:text-sm"
                aria-current={PAGES[i] === page ? 'page' : undefined}
                onClick={() => go(PAGES[i])}
              >
                {n}
              </Button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {view?.sample && (
              <Badge variant="outline" className="text-muted-foreground">
                {s.sample}
              </Badge>
            )}
            <ToggleGroup type="single" size="sm" variant="outline" value={lang} onValueChange={(v) => v && setLang(v as Lang)} aria-label="Language">
              <ToggleGroupItem value="en">EN</ToggleGroupItem>
              <ToggleGroupItem value="tr">TR</ToggleGroupItem>
            </ToggleGroup>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" className="size-8" aria-label={s.theme.label}>
                  <ThemeIcon className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>{s.theme.label}</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as Theme)}>
                  <DropdownMenuRadioItem value="system">{s.theme.system}</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="light">{s.theme.light}</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="dark">{s.theme.dark}</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      {down && (
        <p role="alert" className="border-b bg-warn-bg px-4 py-2 text-center text-sm">
          {s.down}
        </p>
      )}
      {page === '/transactions' ? (
        <Transactions lang={lang} s={s} f={f} today={view?.today ?? new Date().toISOString().slice(0, 10)} onChange={() => void reload()} />
      ) : page === '/assets' ? (
        <Assets lang={lang} s={s} />
      ) : page === '/import' ? (
        <Import s={s} onChange={() => void reload()} />
      ) : view ? (
        <Overview view={view} now={now} lang={lang} chosen={chosen} setCcy={setCcy} period={period} setPeriod={setPeriod} show={show} setShow={setShow} open={open} setOpen={setOpen} go={go} />
      ) : (
        <main className="mx-auto max-w-7xl px-4 py-6 text-sm text-muted-foreground sm:px-6">{down ? s.down : s.loading}</main>
      )}
    </div>
  );
}

interface CcyToggleProps {
  options: Ccy[];
  value: Ccy;
  onChange: (c: Ccy) => void;
  f: Format;
  label: string;
  className?: string;
}

function CcyToggle({ options, value, onChange, f, label, className }: CcyToggleProps) {
  return (
    <ToggleGroup type="single" variant="outline" size="sm" value={value} onValueChange={(v) => v && onChange(v)} aria-label={label} className={className}>
      {options.map((c) => (
        <ToggleGroupItem key={c} value={c} className="px-3">
          {f.symbol(c) === c ? c : `${f.symbol(c)} ${c}`}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

function Empty({ s, go }: { s: (typeof STRINGS)['en']; go: (to: string) => void }): ReactNode {
  return (
    <main className="mx-auto max-w-xl px-4 py-16 text-center sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">{s.empty.title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{s.empty.note}</p>
      <div className="mt-6 flex justify-center gap-3">
        <Button onClick={() => go('/import')}>{s.empty.imp}</Button>
        <Button variant="outline" onClick={() => go('/transactions')}>
          {s.empty.add}
        </Button>
      </div>
    </main>
  );
}

function Stat({ f, label, value, sub, className }: { f: Format; label: string; value: number | null; sub: string; className?: string }) {
    return (
      <Card className={`gap-1 py-4 sm:gap-2 sm:py-6 ${className ?? ''}`}>
        <CardHeader className="px-3 sm:px-6">
          <CardDescription className="text-xs sm:text-sm">{label}</CardDescription>
        </CardHeader>
        <CardContent className="px-3 sm:px-6">
          <Signed value={value ?? 0} text={f.pct(value)} className="text-lg font-semibold tracking-tight sm:text-3xl" />
          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{sub}</p>
        </CardContent>
      </Card>
    );
}

interface OverviewProps {
  view: View;
  now: number;
  lang: Lang;
  chosen: Ccy | null;
  setCcy: (c: Ccy) => void;
  period: Period;
  setPeriod: (p: Period) => void;
  show: Show;
  setShow: (s: Show) => void;
  open: string;
  setOpen: (id: string) => void;
  go: (to: string) => void;
}

function Overview({ view, now, lang, chosen, setCcy, period, setPeriod, show, setShow, open, setOpen, go }: OverviewProps) {
  const s = STRINGS[lang];
  const f = useMemo(() => formatter(lang), [lang]);
  const tot = view.periods[period];
  const ccy = chosen && view.display.includes(chosen) ? chosen : view.home;
  const other = view.display.find((c) => c !== ccy);
  const cpi = tot.benchmarks.find((b) => b.id === 'cpi');
  // Only sources that price something held are worth a warning.
  const troubled = view.sources.filter((x) => x.state !== 'live' && view.holdings.some((h) => h.source === x.id));
  if (view.holdings.length === 0 && view.unpriced.length === 0) {
    return <Empty s={s} go={go} />;
  }
  return (
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-start justify-between gap-3">
            <div>
            <h1 className="text-2xl font-semibold tracking-tight">{s.title}</h1>
            <p className="text-sm text-muted-foreground">
              {s.asOf(f.date(view.today))} · {s.periods[period]}
            </p>
            </div>
            <CcyToggle options={view.display} value={ccy} onChange={setCcy} f={f} label={s.ccyLabel} className="sm:hidden" />
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto">
          <CcyToggle options={view.display} value={ccy} onChange={setCcy} f={f} label={s.ccyLabel} className="hidden sm:flex" />
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={period}
            onValueChange={(v) => v && setPeriod(v as Period)}
            aria-label={s.periodLabel}
            className="grid w-full grid-cols-6 sm:flex sm:w-auto"
          >
            {PERIODS.map((p) => (
              <ToggleGroupItem key={p} value={p} className="px-1 whitespace-nowrap sm:px-3" aria-label={s.periods[p]}>
                <span className="sm:hidden">{s.periodsShort[p]}</span>
                <span className="hidden sm:inline">{s.periods[p]}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 sm:gap-4 lg:grid-cols-4">
          <Card className="col-span-3 gap-2 py-4 sm:py-6 lg:col-span-1">
            <CardHeader>
              <CardDescription>{s.total}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold tracking-tight sm:text-3xl">{f.money(view.value[ccy], ccy)}</div>
              {other && <p className="mt-1 text-sm text-muted-foreground">{f.money(view.value[other], other)}</p>}
              <p className="text-sm text-muted-foreground">{s.paidTotal(f.money(view.costBasis[ccy], ccy))}</p>
            </CardContent>
          </Card>
          <Stat f={f} label={s.homeRet(view.home)} value={tot.returns.home.ret} sub={f.gain(tot.returns.home.gain, view.home)} />
          <Stat f={f} label={s.usdRet} value={tot.returns.usd.ret} sub={f.gain(tot.returns.usd.gain, 'USD')} />
          <Stat f={f} label={s.realRet} value={tot.returns.real.ret} sub={cpi ? s.cpi(f.pct(cpi.ret[view.home], false)) : ''} />
        </div>

        {view.unpriced.length > 0 && (
          <Alert className="border-warn-border bg-warn-bg text-foreground">
            <TriangleAlert className="text-warn" />
            <AlertDescription>{s.noPrice(view.unpriced.join(', '))}</AlertDescription>
          </Alert>
        )}

        {troubled.length > 0 && (
        <Alert className="border-warn-border bg-warn-bg text-foreground">
          <TriangleAlert className="text-warn" />
          <AlertTitle>{s.oldPrices}</AlertTitle>
          <AlertDescription>
            <ul className="list-disc space-y-0.5 pl-4">
              {troubled.map((x) => (
                <li key={x.id}>{s.notice(x.state, x.names[lang], s.ago(minutesSince(x.fetchedAt, now) ?? 0), x.asOf ? f.date(x.asOf) : '—')}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
        )}

        <div className="grid gap-6 lg:grid-cols-3 lg:grid-rows-[auto_1fr]">
            <Card className="self-start lg:col-start-3 lg:row-start-1">
              <CardHeader>
                <CardTitle>{s.bench}</CardTitle>
                <CardDescription>{s.benchNote}</CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{s.benchCols.name}</TableHead>
                      <TableHead className="text-right">{s.benchCols.ret(ccy)}</TableHead>
                      <TableHead className="text-right">{s.benchCols.you}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {tot.benchmarks.map((b) => {
                      const amount = f.pct(b.ahead === null ? null : Math.abs(b.ahead), false);
                      return (
                        <TableRow key={b.id}>
                          <TableCell className="font-medium">{b.names[lang]}</TableCell>
                          <TableCell className="text-right text-muted-foreground">{f.pct(b.ret[ccy])}</TableCell>
                          <TableCell className="text-right">
                            {b.ahead !== null && (
                              <Badge variant="outline" className={b.ahead >= 0 ? 'text-gain' : 'text-loss'}>
                                {b.ahead >= 0 ? s.ahead(amount) : s.behind(amount)}
                              </Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

          <div className="min-w-0 lg:col-span-2 lg:col-start-1 lg:row-span-2 lg:row-start-1">
            <Holdings view={view} now={now} lang={lang} ccy={ccy} s={s} f={f} period={period} show={show} onShow={setShow} open={open} onOpen={(id) => setOpen(open === id ? '' : id)} />
          </div>
            <Card className="self-start lg:col-start-3 lg:row-start-2">
              <CardHeader>
                <CardTitle>{s.sources}</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y text-sm">
                  {view.sources.map((src) => (
                    <li key={src.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                      <span>{src.names[lang]}</span>
                      <Freshness state={src.state} label={`${s.state[src.state]} · ${src.fetchedAt ? s.ago(minutesSince(src.fetchedAt, now)!) : '—'}`} />
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
        </div>

        <p className="text-xs text-muted-foreground">{s.footnote(f.num(view.fx.USD.ask, 2))}</p>
      </main>
  );
}
