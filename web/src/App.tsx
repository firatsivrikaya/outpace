import { Monitor, Moon, Sun, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { PERIODS, type Ccy, type Period, type SourceView, type View } from '../../shared/view.ts';
import { Chart } from './Chart.tsx';
import { api } from './lib/api.ts';
import { Realized } from './Realized.tsx';
import { LimitsForm, Risks } from './Risks.tsx';
import { Targets, TargetsForm } from './Targets.tsx';
import { Holdings, minutesSince, sourceAge, type Show } from './Holdings.tsx';
import { Freshness, Signed } from './bits.tsx';
import { formatter, type Format } from './lib/format.ts';
import { STRINGS, type Lang } from './lib/i18n.ts';
import { forceSample, useView } from './lib/useView.ts';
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

const PAGES = ['/', '/transactions'];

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
// Dates are Istanbul's, whatever the device's clock says, as on the server.
const istanbulToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
const stored = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};
const pick = <T extends string>(key: string, options: readonly T[], fallback: T) =>
  options.find((o) => o === params.get(key)) ?? options.find((o) => o === stored(key)) ?? fallback;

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
  const [show, setShow] = useState<Show>(pick('show', ['ret', 'real'] as const, 'ret'));
  // The view decides which currencies exist; a choice it doesn't offer falls back to home.
  const [chosen, setCcy] = useState<Ccy | null>(params.get('ccy') ?? stored('ccy'));
  const [open, setOpen] = useState(params.get('open') ?? '');
  const [theme, setTheme] = useTheme(savedTheme());
  const s = STRINGS[lang];
  const f = useMemo(() => formatter(lang), [lang]);
  const { view, down, savedAt, now, reload } = useView();
  const [page, go] = usePage();

  // Choices follow the owner between devices. This browser's copy shows them at once, then the server's wins once it
  // answers, unless the address asks for something.
  const synced = useRef(false);
  const sent = useRef<Record<string, string>>({});
  useEffect(() => {
    remember('lang', lang);
    remember('period', period);
    remember('show', show);
    if (chosen) {
      remember('ccy', chosen);
    }
    // Only what changed, or one device's language change would also overwrite another's period.
    const now: Record<string, string> = { lang, period, show, theme, ...(chosen ? { ccy: chosen } : {}) };
    const changed = Object.fromEntries(Object.entries(now).filter(([k, v]) => sent.current[k] !== v));
    sent.current = now;
    if (synced.current && Object.keys(changed).length > 0) {
      void api.setUi(changed).catch(() => {});
    }
  }, [lang, period, show, chosen, theme]);

  useEffect(() => {
    if (!view || view.sample || synced.current) {
      return;
    }
    const { ui } = view;
    const free = (key: string) => (params.has(key) ? undefined : ui[key]);
    const fromServer = <T extends string>(key: string, options: readonly T[], apply: (v: T) => void) => {
      const found = options.find((o) => o === free(key));
      if (found) {
        apply(found);
      }
    };
    fromServer('lang', ['en', 'tr'] as const, setLang);
    fromServer('period', PERIODS, setPeriod);
    fromServer('show', ['ret', 'real'] as const, setShow);
    fromServer('theme', ['light', 'dark', 'system'] as const, setTheme);
    if (free('ccy')) {
      setCcy(free('ccy')!);
    }
    synced.current = true;
  }, [view]);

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
                className="h-11 flex-1 text-xs md:h-8 md:flex-none md:text-sm"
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
      {savedAt !== null && (
        <p role="status" className="border-b bg-warn-bg px-4 py-2 text-center text-sm">
          {s.offline(f.moment(savedAt))}
        </p>
      )}
      {page === '/transactions' ? (
        forceSample ? (
          <p className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-muted-foreground sm:px-6">{s.tx.sampleOnly}</p>
        ) : (
          <Transactions key={view?.today ?? istanbulToday()} lang={lang} s={s} f={f} today={view?.today ?? istanbulToday()} held={view?.holdings ?? []} onChange={() => void reload()} />
        )
      ) : view ? (
        <Overview view={view} now={now} lang={lang} chosen={chosen} setCcy={setCcy} period={period} setPeriod={setPeriod} show={show} setShow={setShow} open={open} setOpen={setOpen} go={go} onChanged={() => void reload()} />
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
        <Button onClick={() => go('/transactions')}>{s.empty.add}</Button>
      </div>
    </main>
  );
}

const MOVES = 5;

function Sources({ sources, lang, now, s, f }: { sources: SourceView[]; lang: Lang; now: number; s: (typeof STRINGS)['en']; f: Format }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1">
      {sources.map((src) => (
        <li key={src.id} className="flex items-center gap-2">
          <span>{src.names[lang]}</span>
          <Freshness state={src.state} label={sourceAge(src, now, s, f)} />
        </li>
      ))}
    </ul>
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
  onChanged: () => void;
}

function Overview({ view, now, lang, chosen, setCcy, period, setPeriod, show, setShow, open, setOpen, go, onChanged }: OverviewProps) {
  const s = STRINGS[lang];
  const f = useMemo(() => formatter(lang), [lang]);
  const tot = view.periods[period];
  const ccy = chosen && view.display.includes(chosen) ? chosen : view.home;
  const other = view.display.find((c) => c !== ccy);
  // Waiting for an evening publication is normal. Only a source that is really behind, and prices something held, warns.
  const troubled = view.sources.filter((x) => (x.state === 'stale' || x.state === 'failed') && view.holdings.some((h) => h.source === x.id));
  if (view.holdings.length === 0 && view.unpriced.length === 0 && view.realized.assets.length === 0) {
    return <Empty s={s} go={go} />;
  }
  const reporting = view.sources.filter((src) => src.asOf !== null || src.error);
  const late = reporting.filter((src) => src.state !== 'live');
  const dollars = ccy === 'USD';
  const ret = dollars ? tot.returns.usd : tot.returns.home;
  const real = dollars ? tot.returns.realUsd : tot.returns.real;
  // The biggest moves, largest first. Under one unit of money it's rounding, not news.
  const moves = tot.moved
    .map((m) => ({ id: m.id, ticker: m.label?.[lang] ?? m.ticker, gain: m.gain[ccy] }))
    .filter((m) => Math.abs(m.gain) >= 1)
    .sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain))
    .slice(0, MOVES);
  const inflationId = dollars ? 'uscpi' : 'cpi';
  const inflation = tot.benchmarks.find((b) => b.id === inflationId);
  // Each currency is compared with what idle money earns in that currency.
  const moneyId = dollars ? 'usmoney' : 'deposit';
  const yearly = ret.perYear !== undefined && ret.perYear !== null;
  const shown = yearly ? ret.perYear! : ret.ret;
  const realShown = yearly ? (real.perYear ?? null) : real.ret;
  const inflationShown = inflation ? (yearly ? (inflation.retPerYear?.[ccy] ?? null) : inflation.ret[ccy]) : null;
  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-6 sm:px-6 sm:py-10">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-sm text-muted-foreground">
            {s.total} · {s.asOf(f.date(view.today))}
          </h1>
          <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums sm:text-6xl">{f.money(view.value[ccy], ccy)}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {other && `${f.money(view.value[other], other)} · `}
            {s.paidTotal(f.money(view.value[ccy] - view.periods.all.returns[dollars ? 'usd' : 'home'].gain, ccy))}
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <CcyToggle options={view.display} value={ccy} onChange={setCcy} f={f} label={s.ccyLabel} />
          <ToggleGroup type="single" variant="outline" size="sm" value={period} onValueChange={(v) => v && setPeriod(v as Period)} aria-label={s.periodLabel} className="grid w-full grid-cols-6 sm:flex sm:w-auto">
            {PERIODS.map((p) => (
              <ToggleGroupItem key={p} value={p} className="px-1 whitespace-nowrap sm:px-3" aria-label={s.periods[p]}>
                <span className="sm:hidden">{s.periodsShort[p]}</span>
                <span className="hidden sm:inline">{s.periods[p]}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-x-4 lg:grid-cols-4">
        <div className="min-w-0 border-t py-3 pr-2 sm:pr-4">
          <p className="truncate text-xs text-muted-foreground">{yearly ? s.chart.perYear : s.cols.ret}</p>
          <Signed value={shown ?? 0} text={f.pct(shown)} className="text-xl font-semibold tracking-tight sm:text-2xl" />
          <p className="truncate text-xs text-muted-foreground">{yearly ? s.chart.inTotal(f.gain(ret.gain, ccy)) : f.gain(ret.gain, ccy)}</p>
        </div>
        <div className="min-w-0 border-t py-3 pr-2 sm:pr-4">
          <p className="truncate text-xs text-muted-foreground">{yearly ? s.chart.realPerYear : s.cols.real}</p>
          <Signed value={realShown ?? 0} text={f.pct(realShown)} className="text-xl font-semibold tracking-tight sm:text-2xl" />
          <p className="truncate text-xs text-muted-foreground">{inflation ? s.inflation(dollars, yearly ? s.chart.aYear(f.pct(inflationShown, false)) : f.pct(inflationShown, false)) : ''}</p>
        </div>
        {tot.benchmarks.filter((b) => !['cpi', 'uscpi', dollars ? 'deposit' : 'usmoney'].includes(b.id)).map((b) => {
          const ahead = (yearly ? b.aheadPerYear?.[ccy] : b.ahead[ccy]) ?? null;
          const gap = f.pct(ahead === null ? null : Math.abs(ahead), false);
          const amount = yearly ? s.chart.aYear(gap) : gap;
          const own = yearly ? (b.retPerYear?.[ccy] ?? null) : b.ret[ccy];
          return (
            <div key={b.id} className="min-w-0 border-t py-3 pr-2 sm:pr-4">
              <p className="truncate text-xs text-muted-foreground">{b.names[lang]}</p>
              <p className={`text-base font-medium tracking-tight sm:text-xl ${(ahead ?? 0) >= 0 ? 'text-gain' : 'text-loss'}`}>{ahead === null ? '—' : ahead >= 0 ? s.ahead(amount) : s.behind(amount)}</p>
              <p className="truncate text-xs text-muted-foreground" title={yearly ? s.chart.theirsNote(b.names[lang]) : undefined}>
                {yearly ? s.chart.theirs(f.pct(own)) : f.pct(own)}
              </p>
            </div>
          );
        })}
      </section>

      {period !== 'all' && moves.length > 0 && (
        <section className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
          <h2 className="font-medium">{s.chart.moved}</h2>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
            {moves.map((m) => (
              <li key={m.id}>
                {m.ticker} <Signed value={m.gain} text={f.gain(m.gain, ccy)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {view.suspects.length > 0 && (
        <Alert className="border-warn-border bg-warn-bg text-foreground">
          <TriangleAlert className="text-warn" />
          <AlertDescription className="text-foreground">
            {view.suspects.map((x) => (
              <p key={x.ticker}>{s.suspect(x.ticker, f.price(x.price, x.ccy), f.price(x.kept, x.ccy))}</p>
            ))}
          </AlertDescription>
        </Alert>
      )}

      {view.unpriced.length > 0 && (
        <Alert className="border-warn-border bg-warn-bg text-foreground">
          <TriangleAlert className="text-warn" />
          <AlertDescription className="text-foreground">{s.noPrice(view.unpriced.join(', '))}</AlertDescription>
        </Alert>
      )}

      {troubled.length > 0 && (
        <Alert className="border-warn-border bg-warn-bg text-foreground">
          <TriangleAlert className="text-warn" />
          <AlertDescription className="text-foreground">
            {troubled.map((x) => (
              <p key={x.id}>
                {s.notice(x.state, x.names[lang], s.ago(minutesSince(x.fetchedAt, now) ?? 0), x.asOf ? f.date(x.asOf) : '—')} {view.holdings.filter((h) => h.source === x.id).map((h) => h.ticker).join(', ')}
              </p>
            ))}
          </AlertDescription>
        </Alert>
      )}

      {tot.chart && <Chart chart={tot.chart} ccy={ccy} inflationId={inflationId} moneyId={moneyId} names={Object.fromEntries(tot.benchmarks.map((b) => [b.id, b.names]))} lang={lang} s={s} f={f} />}

      <Risks risks={view.risks} s={s} f={f} />

      <Holdings view={view} now={now} lang={lang} ccy={ccy} s={s} f={f} period={period} show={show} onShow={setShow} open={open} onOpen={(id) => setOpen(open === id ? '' : id)} onChanged={onChanged} />
      <Targets allocation={view.allocation} targets={view.targets} ccy={ccy} s={s} f={f} />
      <Realized realized={view.realized} ccy={ccy} lang={lang} s={s} f={f} />

      <footer className="space-y-2 text-xs text-muted-foreground">
        <Sources sources={late} lang={lang} now={now} s={s} f={f} />
        <details>
          <summary className="cursor-pointer">{s.allSources}</summary>
          <div className="mt-2">
            <Sources sources={reporting} lang={lang} now={now} s={s} f={f} />
          </div>
        </details>
        {!view.sample && (
          <details>
            <summary className="cursor-pointer">{s.targets.set}</summary>
            <TargetsForm allocation={view.allocation} targets={view.targets} s={s} f={f} onSaved={onChanged} />
          </details>
        )}
        {!view.sample && (
          <details>
            <summary className="cursor-pointer">{s.risk.limits}</summary>
            <LimitsForm limits={view.limits} s={s} f={f} onSaved={onChanged} />
          </details>
        )}
        <p>{s.footnote}</p>
      </footer>
    </main>
  );
}
