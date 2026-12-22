import { Eye, EyeOff, Monitor, Moon, Sun, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { cn } from '@/lib/utils';
import { hrefOf, setAddress } from './lib/address.ts';
import { anyUnsaved, GuardContext, useWhenSaved, type Guard } from './lib/unsaved.ts';
import { formatter } from './lib/format.ts';
import { STRINGS } from './lib/i18n.ts';
import { pick, usePrefs, storage } from './lib/prefs.ts';
import { useOrder } from './lib/useOrder.ts';
import { forceSample, useView } from './lib/useView.ts';
import { useRunning } from './lib/useRunning.ts';
import { Ended } from './Ended.tsx';
import { Overview } from './Overview.tsx';
import { Investments } from './Investments.tsx';
import { PageLink } from './bits.tsx';
import { Settings } from './pages/Settings.tsx';
import { Transactions } from './pages/Transactions.tsx';

const PAGES = ['/', '/transactions', '/investments', '/settings'];

// Asks before something typed is lost. The question waits under the menu, never in the browser's own dialog.
function useAsk() {
  const [waiting, setWaiting] = useState<{ action: () => void } | null>(null);
  const guard = useCallback<Guard>((action) => (anyUnsaved() ? setWaiting({ action }) : action()), []);
  const stay = useCallback(() => setWaiting(null), []);
  useWhenSaved(stay);
  const leave = () => {
    setWaiting(null);
    waiting?.action();
  };
  return { asking: waiting !== null, guard, stay, leave };
}

function usePage(guard: Guard) {
  const [path, setPath] = useState(PAGES.includes(location.pathname) ? location.pathname : '/');
  const open = (to: string) => {
    history.pushState(null, '', hrefOf(to));
    setPath(to);
    scrollTo(0, 0);
  };
  useEffect(() => {
    // Back has moved the address already, so it moves back until the answer is in.
    const back = () => {
      const to = location.pathname;
      if (to !== path && anyUnsaved()) {
        history.pushState(null, '', hrefOf(path));
      }
      guard(() => {
        if (location.pathname !== to) {
          history.pushState(null, '', hrefOf(to));
        }
        setPath(to);
      });
    };
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, [path, guard]);
  const go = (to: string) => guard(() => open(to));
  return [path, go] as const;
}

// Dates are Istanbul's, whatever the device's clock says, as on the server.
const istanbulToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());

export function App() {
  const { view: served, down, savedAt, now, reload } = useView();
  const { lang, period, show, figure, theme, chosen, set, setCcy } = usePrefs(served);
  const [view, saveOrder] = useOrder(served, reload);
  const [open, setOpen] = useState<string[]>(() => new URLSearchParams(location.search).getAll('open'));
  const s = STRINGS[lang];
  const [masked, setMasked] = useState(() => storage.get('masked') === 'yes');
  const f = useMemo(() => formatter(lang, masked), [lang, masked]);
  const mask = (on: boolean) => {
    setMasked(on);
    storage.set('masked', on ? 'yes' : 'no');
  };
  const { asking, guard, stay, leave } = useAsk();
  const [page, go] = usePage(guard);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking) {
      keep.current?.focus();
    }
  }, [asking]);
  useEffect(() => {
    if (page === '/') {
      setAddress({ open });
    }
  }, [page, open]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = `${s.brand} · ${s.nav[Math.max(0, PAGES.indexOf(page))]}`;
  }, [lang, s, page]);

  const { controls, update, ending, quit, restart } = useRunning(reload);
  if (ending) {
    return <Ended ending={ending} s={s} />;
  }

  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;

  return (
    <GuardContext value={guard}>
      <div className="min-h-dvh pb-20 md:pb-0">
        <a href="#content" className="sr-only z-30 rounded-md border bg-background px-3 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
          {s.skip}
        </a>
        <header className="sticky top-0 z-20 border-b bg-background pt-[env(safe-area-inset-top)]">
          <div className="mx-auto flex min-h-14 max-w-7xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-1 sm:px-6">
            {/* Below a wide screen the sample's badge needs the room. */}
            <span className={cn('font-semibold tracking-tight', view?.sample && 'max-lg:sr-only')} translate="no">{s.brand}</span>
            <nav className="fixed inset-x-0 bottom-0 z-20 flex justify-around border-t bg-background px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:static md:justify-start md:gap-1 md:border-0 md:bg-transparent md:p-0">
              {s.nav.map((n, i) => (
                <Button
                  key={n}
                  variant={PAGES[i] === page ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-auto min-h-11 min-w-0 flex-1 px-1 text-center text-xs leading-tight whitespace-normal [overflow-wrap:anywhere] md:h-8 md:min-h-0 md:flex-none md:px-3 md:text-sm md:whitespace-nowrap"
                  asChild
                >
                  <PageLink to={PAGES[i]} go={go} aria-current={PAGES[i] === page ? 'page' : undefined}>
                    {n}
                  </PageLink>
                </Button>
              ))}
            </nav>
            <div className="ml-auto flex items-center gap-2">
              {view?.sample && (
                <Badge variant="outline" className="text-muted-foreground" asChild>
                  {/* A full load, because the made-up portfolio is chosen when the page starts. */}
                  <a href="/" aria-label={`${s.sample}. ${s.leaveSample}`} title={s.leaveSample} className="hover:text-foreground">
                    {s.sample}
                    <X aria-hidden />
                  </a>
                </Badge>
              )}
              <Button
                variant="outline"
                size="icon"
                className="size-8 pointer-coarse:size-11"
                aria-pressed={masked}
                aria-label={masked ? s.mask.show : s.mask.hide}
                title={masked ? s.mask.show : s.mask.hide}
                onClick={() => mask(!masked)}
              >
                {masked ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </Button>
              <ToggleGroup type="single" size="sm" variant="outline" value={lang} onValueChange={(v) => v && set('lang', pick(() => v).lang)} aria-label="Language">
                <ToggleGroupItem value="en">EN</ToggleGroupItem>
                <ToggleGroupItem value="tr">TR</ToggleGroupItem>
              </ToggleGroup>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" className="size-8 pointer-coarse:size-11" aria-label={s.theme.label}>
                    <ThemeIcon className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>{s.theme.label}</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={theme} onValueChange={(v) => set('theme', pick(() => v).theme)}>
                    <DropdownMenuRadioItem value="system">{s.theme.system}</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="light">{s.theme.light}</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="dark">{s.theme.dark}</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
          {asking && (
            <div role="alertdialog" aria-label={s.unsaved.text} className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-t bg-muted px-4 py-2 text-sm">
              <p>{s.unsaved.text}</p>
              <span className="flex gap-2">
                <Button ref={keep} variant="outline" size="sm" onClick={stay}>
                  {s.unsaved.stay}
                </Button>
                <Button variant="ghost" size="sm" onClick={leave}>
                  {s.unsaved.leave}
                </Button>
              </span>
            </div>
          )}
        </header>

        {update && (
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b bg-muted px-4 py-2 text-sm">
            <span role="status">{s.running.ready(update)}</span>
            <Button variant="outline" size="sm" onClick={() => guard(() => restart(update))}>
              {s.running.restart}
            </Button>
          </div>
        )}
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
        <div id="content" tabIndex={-1} className="scroll-mt-14 outline-none">
          {page === '/transactions' ? (
            forceSample ? (
              <p className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-muted-foreground sm:px-6">{s.tx.sampleOnly}</p>
            ) : (
              <Transactions key={view?.today ?? istanbulToday()} lang={lang} s={s} f={f} today={view?.today ?? istanbulToday()} held={view?.holdings ?? []} onChange={() => void reload()} />
            )
          ) : page === '/settings' ? (
            <Settings view={view} s={s} f={f} onQuit={controls ? () => guard(quit) : null} onChanged={() => void reload()} />
          ) : page === '/investments' && view ? (
            <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
              <Investments view={view} lang={lang} ccy={chosen && view.display.includes(chosen) ? chosen : view.home} s={s} f={f} figure={figure} onFigure={(v) => set('figure', v)} onCcy={setCcy} onOrder={saveOrder} />
            </main>
          ) : view ? (
            <Overview view={view} now={now} lang={lang} f={f} chosen={chosen} setCcy={setCcy} period={period} setPeriod={(p) => set('period', p)} show={show} setShow={(v) => set('show', v)} open={open} setOpen={setOpen} go={go} onOrder={saveOrder} onChanged={() => void reload()} />
          ) : (
            <main className="mx-auto max-w-7xl px-4 py-6 text-sm text-muted-foreground sm:px-6">{down ? s.down : s.loading}</main>
          )}
        </div>
      </div>
    </GuardContext>
  );
}
