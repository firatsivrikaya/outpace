import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { asCcy, PERIODS, type Ccy, type Order, type Period, type SourceView, type View } from '../../shared/view.ts';
import { Chart } from './Chart.tsx';
import { Holdings, minutesSince, sourceAge } from './Holdings.tsx';
import { Race } from './Race.tsx';
import { Realized } from './Realized.tsx';
import { LimitsForm, Risks } from './Risks.tsx';
import { Targets, TargetsForm } from './Targets.tsx';
import { Freshness, Signed, Warning } from './bits.tsx';
import type { Format } from './lib/format.ts';
import { STRINGS, type Lang } from './lib/i18n.ts';
import { pick, type Show } from './lib/prefs.ts';
import { benchmarksFor, inflationMeasurable, returnsIn } from './lib/returns.ts';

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
    <ToggleGroup type="single" variant="outline" size="sm" value={value} onValueChange={(v) => {
      const ccy = asCcy(v);
      if (ccy) {
        onChange(ccy);
      }
    }} aria-label={label} className={className}>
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
        {/* A full load, because the made-up portfolio is chosen when the page starts. */}
        <Button variant="outline" asChild>
          <a href="/?sample">{s.empty.sample}</a>
        </Button>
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
  f: Format;
  open: string[];
  setOpen: (ids: string[]) => void;
  go: (to: string) => void;
  onOrder: (order: Order) => void;
  onKeys: () => void;
  onChanged: () => void;
}

export function Overview({ view, now, lang, f, chosen, setCcy, period, setPeriod, show, setShow, open, setOpen, go, onOrder, onKeys, onChanged }: OverviewProps) {
  const s = STRINGS[lang];
  const tot = view.periods[period];
  const ccy = chosen && view.display.includes(chosen) ? chosen : view.home;
  const other = view.display.find((c) => c !== ccy);
  // Waiting for an evening publication is normal. Only a source that is really behind, and prices something held, warns.
  const troubled = view.sources.filter((x) => (x.state === 'stale' || x.state === 'failed') && view.holdings.some((h) => h.source === x.id));
  if (view.holdings.length === 0 && view.unpriced.length === 0 && view.realized.assets.length === 0) {
    return <Empty s={s} go={go} />;
  }
  // US prices that stopped for want of keys need new keys, not patience, so they say that instead.
  const wantsKeys = view.keys !== undefined && view.keys.state !== 'ok';
  const held = view.holdings.filter((h) => troubled.some((x) => x.id === h.source));
  const oldest = troubled.flatMap((x) => (x.asOf ? [x.asOf] : [])).sort()[0];
  const reporting = view.sources.filter((src) => src.asOf !== null || src.error);
  const late = reporting.filter((src) => src.state !== 'live');
  const { ret, real } = returnsIn(tot.returns, ccy);
  // The biggest moves, largest first. Under one unit of money it's rounding, not news.
  const moves = tot.moved
    .map((m) => ({ id: m.id, ticker: m.label?.[lang] ?? m.ticker, gain: m.gain[ccy] }))
    .filter((m) => Math.abs(m.gain) >= 1)
    .sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain))
    .slice(0, MOVES);
  const { inflation: inflationId, money: moneyId, hidden } = benchmarksFor(ccy);
  const measurable = inflationMeasurable(period);
  const inflation = tot.benchmarks.find((b) => b.id === inflationId);
  const yearly = ret.perYear !== undefined && ret.perYear !== null;
  const shown = yearly ? ret.perYear! : ret.ret;
  const realShown = yearly ? (real.perYear ?? null) : real.ret;
  const inflationShown = inflation ? (yearly ? (inflation.retPerYear?.[ccy] ?? null) : inflation.ret[ccy]) : null;
  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-6 sm:px-6 sm:py-10">
      <h1 className="sr-only">{s.title}</h1>
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">
            {s.total} · {s.asOf(f.date(view.today))}
          </p>
          <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums sm:text-6xl">{f.money(view.value[ccy], ccy)}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {other && `${f.money(view.value[other], other)} · `}
            {s.paidTotal(f.money(view.value[ccy] - returnsIn(view.periods.all.returns, ccy).ret.gain, ccy))}
          </p>
          {held.length > 0 && oldest && <Freshness state={troubled.some((x) => x.state === 'failed') ? 'failed' : 'stale'} label={s.oldPrices(held.length, f.shortDate(oldest))} className="mt-1" />}
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <CcyToggle options={view.display} value={ccy} onChange={setCcy} f={f} label={s.ccyLabel} />
          <ToggleGroup type="single" variant="outline" size="sm" value={period} onValueChange={(v) => v && setPeriod(pick(() => v).period)} aria-label={s.periodLabel} className="grid w-full grid-cols-6 sm:flex sm:w-auto">
            {PERIODS.map((p) => (
              <ToggleGroupItem key={p} value={p} className="px-1 whitespace-nowrap sm:px-3" aria-label={s.periods[p]}>
                <span className="sm:hidden">{s.periodsShort[p]}</span>
                <span className="hidden sm:inline">{s.periods[p]}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-x-4">
        <div className="min-w-0 border-t py-3 pr-2 sm:pr-4">
          <p className="truncate text-xs text-muted-foreground">{yearly ? s.chart.perYear : tot.lastClose ? `${s.cols.ret} · ${f.shortDate(tot.lastClose)}` : s.cols.ret}</p>
          <Signed value={shown ?? 0} text={f.pct(shown)} className="text-xl font-semibold tracking-tight sm:text-2xl" />
          <p className="truncate text-xs text-muted-foreground">{yearly ? s.chart.inTotal(f.gain(ret.gain, ccy)) : f.gain(ret.gain, ccy)}</p>
        </div>
        {measurable && (
          <div className="min-w-0 border-t py-3 pr-2 sm:pr-4">
            <p className="truncate text-xs text-muted-foreground">{yearly ? s.chart.realPerYear : s.cols.real}</p>
            <Signed value={realShown ?? 0} text={f.pct(realShown)} className="text-xl font-semibold tracking-tight sm:text-2xl" />
            <p className="truncate text-xs text-muted-foreground">{inflation ? s.inflation(ccy === 'USD', yearly ? s.chart.aYear(f.pct(inflationShown, false)) : f.pct(inflationShown, false)) : ''}</p>
          </div>
        )}
      </section>

      {period !== 'd' && <Race benchmarks={tot.benchmarks.filter((b) => !hidden.includes(b.id) && (measurable || b.id !== inflationId))} value={view.value[ccy]} ccy={ccy} period={period} lang={lang} s={s} f={f} keys={view.keys} onChanged={onChanged} />}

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
        <Warning>
          {view.suspects.map((x) => (
            <p key={x.ticker}>{s.suspect(x.ticker, f.price(x.price, x.ccy), f.price(x.kept, x.ccy))}</p>
          ))}
        </Warning>
      )}

      {view.unpriced.length > 0 && <Warning>{s.noPrice(view.unpriced.join(', '))}</Warning>}

      {troubled.length > 0 && (
        <Warning>
          {troubled.map((x) => (
            <p key={x.id}>
              {x.id === 'quotes' && wantsKeys ? (
                <>
                  {view.keys?.state === 'rejected' ? s.keys.pricesRejected : s.keys.pricesStopped}{' '}
                  <button type="button" className="font-medium underline underline-offset-2 pointer-coarse:min-h-11" onClick={onKeys}>
                    {s.keys.title}
                  </button>
                </>
              ) : (
                s.notice(x.state, x.names[lang], s.ago(minutesSince(x.fetchedAt, now) ?? 0), x.asOf ? f.date(x.asOf) : '—')
              )}{' '}
              {view.holdings.filter((h) => h.source === x.id).map((h) => h.ticker).join(', ')}
            </p>
          ))}
        </Warning>
      )}

      {tot.chart && <Chart chart={tot.chart} ccy={ccy} inflationId={measurable ? inflationId : null} moneyId={moneyId} names={Object.fromEntries(tot.benchmarks.map((b) => [b.id, b.names]))} lang={lang} s={s} f={f} />}

      <Risks risks={view.risks} s={s} f={f} />

      <Holdings view={view} now={now} lang={lang} ccy={ccy} s={s} f={f} period={period} show={show} onShow={setShow} open={open} onOpen={(id) => setOpen(open.includes(id) ? open.filter((x) => x !== id) : [...open, id])} onOrder={onOrder} onChanged={onChanged} />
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
