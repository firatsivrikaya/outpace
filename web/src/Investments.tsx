import { Card, CardContent } from '@/components/ui/card';
import { CLASSES, type Ccy, type ClassId, type HoldingView, type Returns, type View } from '../../shared/view.ts';
import { Signed } from './bits.tsx';
import type { Format } from './lib/format.ts';
import type { Lang, Strings } from './lib/i18n.ts';
import { ordered } from './lib/order.ts';
import { FIGURES, type Figure } from './lib/prefs.ts';
import { returnsIn } from './lib/returns.ts';

interface Props {
  view: View;
  lang: Lang;
  ccy: Ccy;
  s: Strings;
  f: Format;
  figure: Figure;
  onFigure: (f: Figure) => void;
  onCcy: (c: Ccy) => void;
}

// A move over the chosen period, in money and in percent. Either is null when it has no meaning, as a currency's
// percent in itself.
type Move = { gain: number | null; ret: number | null };
type Period = Exclude<Figure, 'qty'>;

const nextOf = (f: Figure) => FIGURES[(FIGURES.indexOf(f) + 1) % FIGURES.length];
const isCash = (h: HoldingView) => h.unit === 'cash' && h.cls !== 'deposit';
const measured = (r: Returns | undefined, ccy: Ccy) => (r ? returnsIn(r, ccy).ret : null);

// Since purchase a holding's money is its open lots against their cost, as a broker shows it.
function moveOf(h: HoldingView, period: Period, view: View, ccy: Ccy): Move {
  const r = measured(view.periods[period].holdings[h.id], ccy);
  const ret = isCash(h) && h.quote === ccy ? null : (r?.ret ?? null);
  if (period === 'all') {
    return { gain: h.cost.kind === 'cash' ? null : h.value[ccy] - h.cost.basis[ccy], ret };
  }
  return { gain: r?.gain ?? null, ret };
}

// The small arrows say the label changes when tapped.
function Arrows() {
  return (
    <svg viewBox="0 0 10 8" aria-hidden className="size-2.5 fill-current">
      <path d="M0 4 4 0.5v7zM10 4 6 0.5v7z" />
    </svg>
  );
}

// Which way a figure moved, drawn so the direction reads without color. Too small a move to name gets no mark.
function Direction({ value }: { value: number }) {
  if (Math.abs(value) <= 0.0005) {
    return null;
  }
  return (
    <svg viewBox="0 0 8 6" aria-hidden className={`mr-1 inline size-2 align-[0.05em] fill-current ${value > 0 ? 'text-gain' : 'rotate-180 text-loss'}`}>
      <path d="M4 0 8 6H0z" />
    </svg>
  );
}

// A broker-style list: the total, then each class with its holdings, biggest first. One label decides what every
// line shows, and a tap on it, or on any figure, moves to the next.
export function Investments({ view, lang, ccy, s, f, figure, onFigure, onCcy }: Props) {
  const label = s.investments.next(s.investments.figure[figure], s.investments.figure[nextOf(figure)]);
  const next = () => onFigure(nextOf(figure));
  const classes = ordered(
    CLASSES.filter((c) => view.holdings.some((h) => h.cls === c)),
    view.order.classes,
    (c) => c,
  );
  const inClass = (c: ClassId) => view.holdings.filter((h) => h.cls === c).sort((a, b) => b.value[ccy] - a.value[ccy]);
  const sum = (moves: Move[]) => (moves.some((m) => m.gain !== null) ? moves.reduce((a, m) => a + (m.gain ?? 0), 0) : null);

  const moveLine = (m: Move, className?: string) => (
    <span className={className}>
      <Direction value={m.gain ?? m.ret ?? 0} />
      {m.gain !== null && <Signed value={m.gain} text={f.gain(m.gain, ccy)} />}
      {m.gain !== null && m.ret !== null && ' '}
      {m.ret !== null && <Signed value={m.ret} text={f.pct(m.ret)} />}
      {m.gain === null && m.ret === null && '—'}
    </span>
  );
  const whole = figure === 'qty' ? null : measured(view.periods[figure].returns, ccy);
  const nextCcy = view.display[(view.display.indexOf(ccy) + 1) % view.display.length];

  const section = (c: ClassId) => {
    const list = inClass(c);
    const value = list.reduce((a, h) => a + h.value[ccy], 0);
    const flat = list.every((h) => isCash(h) && h.quote === ccy);
    const classMove: Move | null =
      figure === 'qty' ? null : { gain: sum(list.map((h) => moveOf(h, figure, view, ccy))), ret: flat ? null : (measured(view.periods[figure].classes[c], ccy)?.ret ?? null) };
    return (
      <section key={c} aria-label={s.classes[c]} className="border-t first:border-t-0">
        <div className="flex items-center gap-3 border-b bg-muted px-6 py-3">
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold">{s.classes[c]}</h3>
            <div className="text-xs text-muted-foreground tabular-nums">{s.share(f.pct(value / view.value[ccy], false))}</div>
          </div>
          <div className="text-right tabular-nums">
            <div className="text-base font-semibold">{f.money(value, ccy)}</div>
            {classMove && moveLine(classMove, 'block text-xs')}
          </div>
        </div>
        <ul className="divide-y">
          {list.map((h) => {
            const title = h.label ? h.label[lang] : h.ticker;
            const price = h.pair ? f.num(h.pair.bid, 2) : isCash(h) || h.cls === 'deposit' ? '' : f.price(h.bid[ccy], ccy);
            const qty = isCash(h) ? f.money(h.qty, h.quote) : h.cls === 'deposit' ? '—' : s.unit(h, f.qty(h.qty));
            const m = figure === 'qty' ? null : moveOf(h, figure, view, ccy);
            return (
              <li key={h.id} className="flex items-center gap-3 py-2 pr-6 pl-10">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{title}</div>
                  <div className="truncate text-xs text-muted-foreground tabular-nums">{price || h.names[lang]}</div>
                </div>
                <button type="button" aria-label={`${title}. ${label}`} onClick={next} className="shrink-0 text-right tabular-nums pointer-coarse:min-h-11">
                  {m ? (
                    <>
                      <div className="text-sm">
                        {m.gain === null ? (
                          '—'
                        ) : (
                          <>
                            <Direction value={m.gain} />
                            <Signed value={m.gain} text={f.gain(m.gain, ccy)} />
                          </>
                        )}
                      </div>
                      <div className="text-xs">{m.ret === null ? '' : <Signed value={m.ret} text={f.pct(m.ret)} />}</div>
                    </>
                  ) : (
                    <>
                      <div className="text-sm">{qty}</div>
                      <div className="text-xs text-muted-foreground">{f.money(h.value[ccy], ccy)}</div>
                    </>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <div>
          {/* A tap on the total moves to the next currency, and the arrows beside the label say it can. */}
          <button
            type="button"
            aria-label={s.investments.next(ccy, nextCcy)}
            disabled={view.display.length < 2}
            onClick={() => onCcy(nextCcy)}
            className="group rounded-md text-left disabled:cursor-default"
          >
            <span className="flex items-center gap-1 text-sm text-muted-foreground group-enabled:group-hover:text-foreground">
              {s.investments.total} · {ccy}
              {view.display.length > 1 && <Arrows />}
            </span>
            <span className="block text-3xl font-semibold tracking-tight tabular-nums">{f.money(view.value[ccy], ccy)}</span>
          </button>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-sm tabular-nums">
            {/* First and a fixed width, so it stays under the pointer whatever it shows and taps can follow each other. */}
            <button type="button" aria-label={label} onClick={next} className="inline-flex w-20 shrink-0 items-center gap-1 rounded-sm text-muted-foreground hover:text-foreground pointer-coarse:min-h-11">
              {s.investments.figure[figure]}
              <Arrows />
            </button>
            {whole && moveLine({ gain: whole.gain, ret: whole.ret }, 'font-medium')}
          </div>
        </div>
      </div>
      <div className="grid items-start gap-4 md:grid-cols-2">
        {/* US stocks are usually the longest list, so they get a column of their own and lead on a phone. */}
        {[classes.filter((c) => c === 'us'), classes.filter((c) => c !== 'us')]
          .filter((group) => group.length > 0)
          .map((group) => (
            <Card key={group[0]} className="gap-0 overflow-hidden py-0">
              <CardContent className="px-0">{group.map(section)}</CardContent>
            </Card>
          ))}
      </div>
    </div>
  );
}
