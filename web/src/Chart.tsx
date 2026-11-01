import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Ccy, ChartView, Names } from '../../shared/view.ts';
import type { Format } from './lib/format.ts';
import type { Lang, Strings } from './lib/i18n.ts';

const HEIGHT = 240;
const TOP = 8;
const BOTTOM = 24;
const LEFT = 60;
// The right edge keeps room for the names at the end of the lines, when there's width for them.
const LABELS_FROM = 620;
const LABEL_ROOM = 104;
const LINE_HEIGHT = 15;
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
const OFF_AT_FIRST = ['gold', 'usd', 'bist', 'deposit', 'usmoney'];
const OFF_KEY = 'chartOff';

function savedOff(): string[] | null {
  try {
    const saved = localStorage.getItem(OFF_KEY);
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
  inflationId: string;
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

function spread(wanted: number[]) {
  const order = wanted.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < order.length; k++) {
    order[k].y = Math.max(order[k].y, order[k - 1].y + LINE_HEIGHT);
  }
  // Pushed down past the plot, the whole stack moves back up.
  const over = Math.max(0, order.at(-1)!.y - (HEIGHT - BOTTOM));
  const placed: number[] = [];
  for (const { y, i } of order) {
    placed[i] = y - over;
  }
  return placed;
}

export function Chart({ chart, ccy, inflationId, moneyId, names, lang, s, f }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const [picked, setPicked] = useState<string[] | null>(savedOff);
  const [focus, setFocus] = useState<string | null>(null);

  useEffect(() => {
    const el = box.current!;
    const observer = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const lines = useMemo(() => {
    const data = chart.lines[ccy];
    const benchmark = (id: string): Line[] => (data.benchmarks[id] ? [{ id, name: names[id]?.[lang] ?? id, color: COLORS[id], points: data.benchmarks[id] }] : []);
    return [
      { id: 'value', name: s.chart.value, color: 'var(--foreground)', points: data.value, strong: true },
      { id: 'invested', name: s.chart.invested, color: 'var(--muted-foreground)', points: data.invested },
      ...[inflationId, 'spx', 'ndx', 'gold', 'usd', 'bist', moneyId].flatMap(benchmark),
    ] as Line[];
  }, [chart, ccy, inflationId, moneyId, names, lang, s]);

  // Only the essentials start in colour, and fewer on a phone. Choices stay on this device.
  const off = new Set(picked ?? (width > 0 && width < LABELS_FROM ? ['spx', 'ndx', ...OFF_AT_FIRST] : OFF_AT_FIRST));
  const toggle = (id: string) => {
    const next = off.has(id) ? [...off].filter((x) => x !== id) : [...off, id];
    setPicked(next);
    try {
      localStorage.setItem(OFF_KEY, JSON.stringify(next));
    } catch {}
  };
  const lit = lines.filter((l) => !off.has(l.id));
  const stroke = (l: Line) => (off.has(l.id) && focus !== l.id ? 'var(--border)' : l.color);
  const fade = (l: Line) => (focus && focus !== l.id ? 0.15 : 1);

  const every = lines.flatMap((l) => l.points);
  const ticks = ticksFor(Math.min(...every), Math.max(...every));
  const low = ticks[0];
  const high = ticks.at(-1)!;
  const labelled = width >= LABELS_FROM;
  const right = width - (labelled ? LABEL_ROOM : 8);
  const last = chart.days.length - 1;
  const x = (i: number) => LEFT + ((right - LEFT) * i) / last;
  const y = (v: number) => TOP + ((HEIGHT - TOP - BOTTOM) * (high - v)) / (high - low || 1);
  const pathOf = (points: number[]) => points.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const short = (v: number) => new Intl.NumberFormat(lang === 'tr' ? 'tr-TR' : 'en-GB', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
  const dates = [0, Math.round(last / 3), Math.round((2 * last) / 3), last];
  const ends = spread(lines.map((l) => y(l.points[last])));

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
  const summary = lit.map((l) => `${l.name} ${f.money(l.points[last], ccy)}`).join(', ');
  const shown = at === null ? null : lit.map((l) => ({ ...l, now: l.points[at] })).sort((a, b) => b.now - a.now);

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-medium">{s.chart.title}</h2>
      <ul className="flex flex-wrap gap-x-1 gap-y-1 text-xs">
        {lines.map((l) => (
          <li key={l.id}>
            <button
              type="button"
              aria-pressed={!off.has(l.id)}
              className={`flex h-7 items-center gap-1.5 rounded-md px-1.5 hover:bg-muted ${off.has(l.id) ? 'text-muted-foreground/60' : 'text-muted-foreground'}`}
              onPointerEnter={() => setFocus(l.id)}
              onPointerLeave={() => setFocus(null)}
              onFocus={() => setFocus(l.id)}
              onBlur={() => setFocus(null)}
              onClick={() => toggle(l.id)}
            >
              <span className="h-0.5 w-3 rounded-full" style={{ background: stroke(l) }} aria-hidden />
              {l.name}
            </button>
          </li>
        ))}
      </ul>
      <div ref={box} className="relative" style={{ height: HEIGHT }}>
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
            onPointerLeave={() => setAt(null)}
            onKeyDown={key}
            onBlur={() => setAt(null)}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line x1={LEFT} x2={right} y1={y(t)} y2={y(t)} stroke="var(--border)" />
                <text x={LEFT - 8} y={y(t) + 4} textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
                  {short(t)}
                </text>
              </g>
            ))}
            {dates.map((i, n) => (
              <text key={i} x={x(i)} y={HEIGHT - 6} textAnchor={n === 0 ? 'start' : n === 3 ? 'end' : 'middle'} className="fill-muted-foreground text-[11px]">
                {f.shortDate(chart.days[i])}
                {chart.days.length > 60 ? ` ${chart.days[i].slice(2, 4)}` : ''}
              </text>
            ))}
            {[...lines].sort((a, b) => Number(!off.has(a.id)) - Number(!off.has(b.id)) || Number(a.id === focus) - Number(b.id === focus)).map((l) => (
              <path key={l.id} d={pathOf(l.points)} fill="none" stroke={stroke(l)} opacity={fade(l)} strokeWidth={l.id === focus ? 3 : l.strong ? 2.5 : 1.5} strokeLinejoin="round" strokeLinecap="round" className="transition-opacity" />
            ))}
            {lines.map((l) => (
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
                onClick={() => toggle(l.id)}
              />
            ))}
            {labelled &&
              lines.map((l, i) => (
                <text
                  key={l.id}
                  x={right + 8}
                  y={ends[i] + 4}
                  opacity={off.has(l.id) ? 0.5 : fade(l)}
                  className={`cursor-pointer text-[11px] ${l.strong ? 'fill-foreground font-medium' : 'fill-muted-foreground'}`}
                  onPointerEnter={() => setFocus(l.id)}
                  onPointerLeave={() => setFocus(null)}
                  onClick={() => toggle(l.id)}
                >
                  {l.name}
                </text>
              ))}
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
        {shown && at !== null && (
          <div
            className="pointer-events-none absolute top-1 z-10 w-48 rounded-md border bg-popover p-2 text-xs text-popover-foreground shadow-md"
            style={x(at) > width / 2 ? { left: Math.max(0, x(at) - 204) } : { left: Math.min(width - 192, x(at) + 12) }}
          >
            <p className="mb-1 font-medium">{f.date(chart.days[at])}</p>
            <ul className="space-y-0.5 tabular-nums">
              {shown.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="h-0.5 w-2 shrink-0 rounded-full" style={{ background: l.color }} aria-hidden />
                    <span className="truncate">{l.name}</span>
                  </span>
                  <span>{f.money(l.now, ccy)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{s.chart.note}</p>
    </section>
  );
}
