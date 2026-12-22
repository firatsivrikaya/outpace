import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { AssetView } from '../../shared/view.ts';
import { ConnectStocks, useKeys } from './ConnectStocks.tsx';
import { FieldProblem } from './bits.tsx';
import { api } from './lib/api.ts';
import type { Lang, Strings } from './lib/i18n.ts';
import type { Wrong } from './lib/useSave.ts';

interface Props {
  lang: Lang;
  s: Strings;
  value: AssetView | null;
  wrong: Wrong | null;
  onPick: (a: AssetView | null) => void;
}

// Pick-from-search: entries always carry a real id. Neither TEFAS nor BIST has a list here, so a code that could be
// either is offered as both.
export function AssetPicker({ lang, s, value, wrong, onPick }: Props) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [found, setFound] = useState<{ q: string; assets: AssetView[] }>({ q: '', assets: [] });
  // US stocks need the person's own Alpaca keys. Without them a US ticker finds nothing, so the search says why.
  const [keys, setKeys] = useKeys();
  const unlinked = keys?.state === 'none';
  const [connecting, setConnecting] = useState(false);
  const [searches, setSearches] = useState(0);
  const id = useId();
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (q.trim() === '') {
      setFound({ q, assets: [] });
      return;
    }
    let current = true;
    const answer = (assets: AssetView[]) => current && setFound({ q, assets });
    const timer = setTimeout(() => void api.assets(q).then(answer, () => answer([])), 150);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [q, searches]);

  const code = q.trim().toUpperCase();
  const typed = (market: string, en: string, tr: string, shape: RegExp): AssetView[] =>
    shape.test(code) && !found.assets.some((a) => a.id === `${market}:${code}`) ? [{ id: `${market}:${code}`, market, symbol: code, quote: 'TRY', names: { en, tr } }] : [];
  const options = [...found.assets.slice(0, 8), ...typed('TEFAS', 'TEFAS fund', 'TEFAS fonu', /^[A-Z0-9]{3}$/), ...typed('BIST', 'BIST stock', 'BIST hissesi', /^[A-Z0-9]{3,6}$/)];
  const at = Math.min(active, options.length - 1);
  const shown = open && !value && !connecting && options.length > 0;
  const nothing = open && !value && !connecting && q.trim() !== '' && found.q === q && options.length === 0;

  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const pick = (a: AssetView) => {
    onPick(a);
    setQ('');
    setOpen(false);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      if (shown) {
        setActive((at + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
      }
    } else if (e.key === 'Enter' && shown) {
      e.preventDefault();
      pick(options[at]);
    } else if (e.key === 'Escape' && shown) {
      e.stopPropagation();
      setOpen(false);
    }
  };

  const hint = (
    <p>
      {s.connect.hint}{' '}
      <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={() => setConnecting(true)}>
        {s.connect.open}
      </button>
    </p>
  );

  return (
    <div className="space-y-1 text-xs text-muted-foreground">
      <label htmlFor={id} className="block">{s.tx.fields.asset}</label>
      <div className="relative">
        <Input
          id={id}
          name="asset"
          role="combobox"
          aria-expanded={shown}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={shown ? `${id}-${at}` : undefined}
          aria-invalid={wrong?.field === 'asset' || undefined}
          aria-describedby={wrong?.field === 'asset' ? 'asset-error' : undefined}
          autoComplete="off"
          spellCheck={false}
          value={value ? `${value.symbol} · ${value.names[lang]}` : q}
          onChange={(e) => {
            // A picked asset's label is no search, so the first letter typed after it starts one.
            setQ(value && e.target.value.includes(' · ') ? ((e.nativeEvent as InputEvent).data ?? '') : e.target.value);
            onPick(null);
            setActive(0);
            setOpen(true);
          }}
          onFocus={(e) => {
            setOpen(true);
            e.target.select();
          }}
          onBlur={() => setOpen(false)}
          onKeyDown={key}
          placeholder={s.assets.placeholder}
        />
        {shown && (
          // Pressing in the list must not take the focus from the box, which would close it before the click.
          <div onMouseDown={(e) => e.preventDefault()} className="absolute z-10 mt-1 w-full overflow-hidden rounded-md border bg-popover text-sm text-popover-foreground shadow-md">
            <ul ref={list} id={`${id}-list`} role="listbox" aria-label={s.tx.fields.asset} className="max-h-64 overflow-auto overscroll-contain p-1">
              {options.map((a, i) => (
                <li
                  key={a.id}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={i === at}
                  className={cn('flex cursor-pointer items-baseline gap-2 rounded-sm px-2 py-1.5 pointer-coarse:py-3', i === at && 'bg-accent')}
                  onMouseMove={() => setActive(i)}
                  onClick={() => pick(a)}
                >
                  <span className="font-medium" translate="no">{a.symbol}</span>
                  <span className="truncate text-xs text-muted-foreground">{a.names[lang]}</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">{a.market}</span>
                </li>
              ))}
            </ul>
            {/* A US ticker can look like a BIST code, so the list of guesses says it too. */}
            {unlinked && <div className="border-t px-3 py-2 text-xs text-muted-foreground">{hint}</div>}
          </div>
        )}
      </div>
      <FieldProblem wrong={wrong} of="asset" />
      {nothing && <p role="status">{s.assets.none(q.trim())}</p>}
      {connecting && !value ? (
        <ConnectStocks
          s={s}
          onDone={(now) => {
            setKeys(now);
            setConnecting(false);
            setOpen(true);
            // The stock list arrives a moment after the keys are accepted.
            for (const wait of [2000, 6000]) {
              setTimeout(() => setSearches((n) => n + 1), wait);
            }
          }}
        />
      ) : (
        unlinked && !value && !shown && hint
      )}
    </div>
  );
}
