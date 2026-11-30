import { useEffect, useId, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import type { Ccy, ChartView, Names } from '../../shared/view.ts';
import type { Format } from './lib/format.ts';
import { Signed } from './bits.tsx';
import type { Lang, Strings } from './lib/i18n.ts';
import { storage } from './lib/prefs.ts';

const HEIGHT = 300;
const TOP = 8;
const BOTTOM = 24;
const LEFT = 60;
const RIGHT = 8;
const MONEY_THERE = 0.1;
const COLORS: Record<string, string> = {
  cpi: 'var(--series-1)',
  uscpi: 'var(--series-1)',
  spx: 'var(--series-2)',
  ndx: 'var(--series-3)',
  gold: 'var(--series-4)',
  bist: 'var(--series-5)',
  deposit: 'var(--series-6)',
  usmoney: 'var(--series-6)',
  usd: 'var(--series-7)',
};
const OFF_KEY = 'chartOff';

function savedOff(): string[] | null {
  try {
    const saved = storage.get(OFF_KEY);
    return saved ? (JSON.parse(saved) as string[]) : null;
  } catch {
    return null;
  }
}

interface Line {
  id: string;
  name: string;
  color: string;
  points: number[];
  strong?: boolean;
}

interface Props {
  chart: ChartView;
  ccy: Ccy;
  // Null over a period too short for inflation to mean anything.
  inflationId: string | null;
  moneyId: string;
  names: Record<string, Names>;
  lang: Lang;
  s: Strings;
  f: Format;
}

// Round steps for the value axis, so its labels read as numbers people use.
function ticksFor(min: number, max: number) {
  const rough = (max - min || Math.abs(max) || 1) / 4;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * size).find((x) => x >= rough)!;
  const ticks: number[] = [];
  for (let v = Math.floor(min / step) * step; v < max + step; v += step) {
    ticks.push(v);
  }
  return ticks;
}

export function Chart({ chart, ccy, inflationId, moneyId, names, lang, s, f }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const plot = useId();
  const [width, setWidth] = useState(0);
  const [pointer, setAt] = useState<number | null>(null);
  const [picked, setPicked] = useState<string[] | null>(savedOff);
  const [focus, setFocus] = useState<string | null>(null);

  useEffect(() => {
    const el = box.current!;
    const observer = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const invested = chart.lines[ccy].invested;
  const start = Math.min(Math.max(0, invested.findIndex((v) => v >= MONEY_THERE * invested[invested.length - 1])), Math.max(0, invested.length - 2));
  const days = chart.days.slice(start);

  const lines = useMemo(() => {
    const data = chart.lines[ccy];
    const gain = (points: number[]) => points.map((v, i) => v - data.invested[i]).slice(start);
    return [
      { id: 'value', name: s.chart.value, color: 'var(--foreground)', points: gain(data.value), strong: true },
      ...[inflationId, 'spx', 'ndx', 'gold', 'usd', 'bist', moneyId].flatMap((id): Line[] => (id && data.benchmarks[id] ? [{ id, name: names[id]?.[lang] ?? id, color: COLORS[id], points: gain(data.benchmarks[id]) }] : [])),
    ];
  }, [chart, ccy, start, inflationId, moneyId, names, lang, s]);

  // Until the owner picks, show what the race says: inflation and every option that beat the portfolio.
  const off = new Set(picked ?? lines.filter((l) => !l.strong && l.id !== inflationId && l.points[l.points.length - 1] <= lines[0].points[lines[0].points.length - 1]).map((l) => l.id));
  const toggle = (id: string) => {
    const next = off.has(id) ? [...off].filter((x) => x !== id) : [...off, id];
    setPicked(next);
    storage.set(OFF_KEY, JSON.stringify(next));
  };
  const lit = lines.filter((l) => !off.has(l.id));
  const fade = (l: Line) => (focus && focus !== l.id ? 0.15 : 1);

  const every = [0, ...(lit.length > 0 ? lit : lines).flatMap((l) => l.points)];
  const low = Math.min(...every);
  const ticks = ticksFor(low, Math.max(...every)).filter((t) => t >= low);
  const high = ticks.at(-1)!;
  const right = width - RIGHT;
  const last = days.length - 1;
  const x = (i: number) => LEFT + ((right - LEFT) * i) / last;
  const y = (v: number) => TOP + ((HEIGHT - TOP - BOTTOM) * (high - v)) / (high - low || 1);
  const pathOf = (points: number[]) => points.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const short = f.compact;
  const dates = [...new Set([0, Math.round(last / 3), Math.round((2 * last) / 3), last])];
  const at = pointer === null ? null : Math.min(pointer, last);
  const day = at ?? last;

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const left = e.currentTarget.getBoundingClientRect().left;
    setAt(Math.max(0, Math.min(last, Math.round(((e.clientX - left - LEFT) / (right - LEFT)) * last))));
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const by = e.key === 'ArrowLeft' ? -1 : 1;
      setAt((v) => Math.max(0, Math.min(last, (v ?? last) + by)));
    }
    if (e.key === 'Escape') {
      setAt(null);
    }
  };
  // Touch focuses a row after the finger has left it, which would keep the other lines faded.
  const focusRow = (e: FocusEvent<HTMLButtonElement>, id: string) => {
    if (e.currentTarget.matches(':focus-visible')) {
      setFocus(id);
    }
  };
  const toggleUnlessTouch = (e: MouseEvent, id: string) => {
    if ((e.nativeEvent as globalThis.PointerEvent).pointerType !== 'touch') {
      toggle(id);
    }
  };
  const summary = lit.map((l) => `${l.name} ${f.gain(l.points[last], ccy)}`).join(', ');

  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-medium">{s.chart.title}</h2>
        <p className="text-xs text-muted-foreground tabular-nums">
          {f.date(days[day])}
          {at !== null && lit[0]?.strong && (
            <span className="lg:hidden">
              {' · '}
              <Signed value={lit[0].points[at]} text={f.gain(lit[0].points[at], ccy)} />
            </span>
          )}
        </p>
      </div>
      <div className="grid gap-x-6 gap-y-3 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <div ref={box} className="min-w-0" style={{ height: HEIGHT }}>
          {width > 0 && (
            <svg
              width={width}
              height={HEIGHT}
              role="img"
              aria-label={`${s.chart.title}. ${summary}`}
              tabIndex={0}
              className="touch-pan-y rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
              onPointerMove={move}
              onPointerDown={move}
              onPointerLeave={(e) => e.pointerType === 'mouse' && setAt(null)}
              onKeyDown={key}
              onBlur={() => setAt(null)}
            >
              <clipPath id={plot}>
                <rect x={LEFT} y={0} width={Math.max(0, right - LEFT)} height={HEIGHT - BOTTOM} />
              </clipPath>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={LEFT} x2={right} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--muted-foreground)' : 'var(--border)'} />
                  <text x={LEFT - 8} y={y(t) + 4} textAnchor="end" className="fill-muted-foreground text-xs tabular-nums">
                    {short(t)}
                  </text>
                </g>
              ))}
              {dates.map((i, n) => (
                <text key={i} x={x(i)} y={HEIGHT - 6} textAnchor={n === 0 ? 'start' : n === dates.length - 1 ? 'end' : 'middle'} className="fill-muted-foreground text-xs">
                  {f.shortDate(days[i])}
                  {days.length > 60 ? ` ${days[i].slice(2, 4)}` : ''}
                </text>
              ))}
              <g clipPath={`url(#${CSS.escape(plot)})`}>
                {[...lit, ...lines.filter((l) => off.has(l.id) && l.id === focus)].sort((a, b) => Number(a.id === focus) - Number(b.id === focus)).map((l) => (
                  <path
                    key={l.id}
                    d={pathOf(l.points)}
                    fill="none"
                    stroke={l.color}
                    opacity={fade(l)}
                    strokeWidth={l.id === focus ? 3 : l.strong ? 2.5 : 2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    className="transition-opacity"
                  />
                ))}
                {lit.map((l) => (
                  <path
                    key={l.id}
                    d={pathOf(l.points)}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                    pointerEvents="stroke"
                    className="cursor-pointer"
                    onPointerEnter={() => setFocus(l.id)}
                    onPointerLeave={() => setFocus(null)}
                    onClick={(e) => toggleUnlessTouch(e, l.id)}
                  />
                ))}
              </g>
              {at !== null && (
                <g>
                  <line x1={x(at)} x2={x(at)} y1={TOP} y2={HEIGHT - BOTTOM} stroke="var(--muted-foreground)" />
                  {lit.map((l) => (
                    <circle key={l.id} cx={x(at)} cy={y(l.points[at])} r={3.5} fill={l.color} stroke="var(--background)" strokeWidth={2} />
                  ))}
                </g>
              )}
            </svg>
          )}
        </div>
        <ul className="grid grid-cols-2 content-start gap-x-3 text-xs lg:grid-cols-1 lg:text-sm">
          {lines.map((l) => {
            const on = !off.has(l.id);
            return (
              <li key={l.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  className={`flex h-10 w-full items-center gap-1.5 rounded-md px-1 hover:bg-muted pointer-coarse:h-11 lg:h-7 lg:gap-2 lg:px-1.5 ${on ? 'text-foreground' : 'text-muted-foreground'}`}
                  onPointerEnter={() => setFocus(l.id)}
                  onPointerLeave={() => setFocus(null)}
                  onFocus={(e) => focusRow(e, l.id)}
                  onBlur={() => setFocus(null)}
                  onClick={() => toggle(l.id)}
                >
                  <svg width="16" height="10" className="shrink-0" aria-hidden>
                    <line x1="1" x2="15" y1="5" y2="5" stroke={on ? l.color : 'currentColor'} opacity={on ? 1 : 0.4} strokeWidth={l.strong ? 3 : 2} strokeLinecap="round" />
                  </svg>
                  <span className={`min-w-0 truncate text-left ${l.strong ? 'font-medium' : ''}`}>{l.name}</span>
                  {on && (
                    <span className="ml-auto shrink-0 tabular-nums">
                      <span className="lg:hidden">
                        <Signed value={l.points[day]} text={`${l.points[day] > 0 ? '+' : ''}${short(l.points[day])}`} />
                      </span>
                      <span className="hidden lg:inline">
                        <Signed value={l.points[day]} text={f.gain(l.points[day], ccy)} />
                      </span>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="text-xs text-pretty text-muted-foreground">{s.chart.note}</p>
    </section>
  );
}
