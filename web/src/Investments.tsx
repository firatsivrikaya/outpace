import { ArrowUpDown, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { CLASSES, type Ccy, type ClassId, type HoldingView, type Returns, type View } from '../../shared/view.ts';
import { Signed } from './bits.tsx';
import { MoveButtons } from './Holdings.tsx';
import { api } from './lib/api.ts';
import type { Format } from './lib/format.ts';
import type { Lang, Strings } from './lib/i18n.ts';
import { moved, ordered } from './lib/order.ts';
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

// A broker-style list: the total, then a card for each class with its holdings, biggest first. One label decides what
// every line shows, and a tap on it, or on any figure, moves to the next.
export function Investments({ view, lang, ccy, s, f, figure, onFigure, onCcy }: Props) {
  const label = s.investments.next(s.investments.figure[figure], s.investments.figure[nextOf(figure)]);
  const next = () => onFigure(nextOf(figure));
  const [sections, setSections] = useState(view.order.sections);
  const [reordering, setReordering] = useState(false);
  useEffect(() => setSections(view.order.sections), [view.order.sections]);
  const held = ordered(
    CLASSES.filter((c) => view.holdings.some((h) => h.cls === c)),
    view.order.classes,
    (c) => c,
  );
  // Until the user arranges them, US stocks lead, as they're usually the longest list.
  const classes = ordered([...held.filter((c) => c === 'us'), ...held.filter((c) => c !== 'us')], sections, (c) => c);
  const [folded, setFolded] = useState(view.order.folded);
  useEffect(() => setFolded(view.order.folded), [view.order.folded]);
  const store = (next: { sections: string[]; folded: string[] }) => {
    if (!view.sample) {
      void api.setOrder({ ...view.order, ...next });
    }
  };
  const save = (next: string[]) => {
    setSections(next);
    store({ sections: next, folded });
  };
  const move = (c: ClassId, by: -1 | 1) => save(moved(classes, c, by));
  // A folded card keeps its band, which already carries the class's value, share and move.
  const fold = (c: ClassId) => {
    const next = folded.includes(c) ? folded.filter((x) => x !== c) : [...folded, c];
    setFolded(next);
    store({ sections, folded: next });
  };
  // A drag ends in a click on the band it began on, which mustn't also fold the card.
  const dragged = useRef(false);

  // A card dragged by its header takes the place of the card under the pointer, at once, and is saved when let go.
  // Until then it is drawn as a dashed outline, which marks where it will land, and its name follows the pointer.
  // A mouse can drag at any time. A finger drags only while reordering, or it couldn't scroll the page from a header.
  const [drag, setDrag] = useState<{ c: ClassId; x: number; y: number } | null>(null);
  const dragging = drag?.c ?? null;
  // The order as the drag has it now, ahead of the next render.
  const now = useRef(classes);
  now.current = classes;
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  // The page listens, not the header: a card that changes place is taken out and put back, and would stop hearing
  // the pointer it had captured.
  const press = (c: ClassId, x0: number, y0: number) => {
    let moving = false;
    dragged.current = false;
    // The card it last traded places with. That card may still be under the pointer after the trade, and trading
    // again would send both back.
    let traded: string | null = null;
    const onMove = (e: PointerEvent) => {
      // A press becomes a drag once the pointer has moved a little, so a click stays a click.
      if (!moving && Math.hypot(e.clientX - x0, e.clientY - y0) <= 4) {
        return;
      }
      moving = true;
      setDrag({ c, x: e.clientX, y: e.clientY });
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-class]')?.getAttribute('data-class');
      if (!over || over === c) {
        traded = null;
        return;
      }
      if (over === traded) {
        return;
      }
      traded = over;
      const next = now.current.filter((x) => x !== c);
      next.splice(now.current.indexOf(over as ClassId), 0, c);
      now.current = next;
      setSections(next);
    };
    const end = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      stop.current = null;
      setDrag(null);
      if (moving) {
        dragged.current = true;
        save(now.current);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    stop.current = end;
  };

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

  const section = (c: ClassId, i: number) => {
    const list = inClass(c);
    const open = !folded.includes(c);
    const value = list.reduce((a, h) => a + h.value[ccy], 0);
    const flat = list.every((h) => isCash(h) && h.quote === ccy);
    const classMove: Move | null =
      figure === 'qty' ? null : { gain: sum(list.map((h) => moveOf(h, figure, view, ccy))), ret: flat ? null : (measured(view.periods[figure].classes[c], ccy)?.ret ?? null) };
    return (
      <section aria-label={s.classes[c]}>
        <div
          className={cn('flex cursor-grab items-center gap-3 bg-muted px-6 py-3 select-none active:cursor-grabbing', open && 'border-b', reordering && 'touch-none')}
          onPointerDown={(e) => {
            if ((e.pointerType !== 'mouse' && !reordering) || e.button !== 0 || (e.target as Element).closest('button:not([aria-expanded])')) {
              return;
            }
            press(c, e.clientX, e.clientY);
          }}
          // A click anywhere on the band folds the card, the title's own included. While reordering the band is for
          // moving, so a finger that taps it doesn't fold the card by mistake.
          onClick={() => {
            if (dragged.current) {
              dragged.current = false;
            } else if (!reordering) {
              fold(c);
            }
          }}
        >
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold">
              <button type="button" aria-expanded={open} className="-ml-5 flex cursor-[inherit] items-center gap-1 rounded-sm text-left">
                <ChevronRight aria-hidden className={cn('size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', open && 'rotate-90')} />
                {s.classes[c]}
              </button>
            </h3>
            <div className="text-xs text-muted-foreground tabular-nums">{s.share(f.pct(value / view.value[ccy], false))}</div>
          </div>
          {reordering && <MoveButtons s={s} label={s.classes[c]} up={i > 0 ? () => move(c, -1) : undefined} down={i < classes.length - 1 ? () => move(c, 1) : undefined} />}
          <div className="text-right tabular-nums">
            <div className="text-base font-semibold">{f.money(value, ccy)}</div>
            {classMove && moveLine(classMove, 'block text-xs')}
          </div>
        </div>
        {open && (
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
        )}
      </section>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3">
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
        {classes.length > 1 && (
          <Button variant={reordering ? 'secondary' : 'outline'} size="sm" aria-pressed={reordering} aria-label={reordering ? s.reorder.done : s.reorder.start} onClick={() => setReordering(!reordering)}>
            <ArrowUpDown className="size-4 sm:hidden" />
            <span className={reordering ? '' : 'hidden sm:inline'}>{reordering ? s.reorder.done : s.reorder.start}</span>
          </Button>
        )}
      </div>
      {/* The cards fill two columns in order, down the first and then the second. */}
      <div className={cn('gap-4 md:columns-2', dragging && 'select-none')}>
        {classes.map((c, i) => (
          <Card key={c} data-class={c} className={cn('mb-4 break-inside-avoid gap-0 overflow-hidden py-0', dragging === c && 'border-2 border-dashed border-foreground/50 shadow-none *:opacity-30')}>
            <CardContent className="px-0">{section(c, i)}</CardContent>
          </Card>
        ))}
      </div>
      {drag && (
        <div aria-hidden className="pointer-events-none fixed z-50 rounded-md border bg-background px-3 py-1.5 text-sm font-semibold shadow-lg" style={{ left: drag.x + 14, top: drag.y + 14 }}>
          {s.classes[drag.c]}
        </div>
      )}
    </div>
  );
}
