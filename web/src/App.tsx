import { Eye, EyeOff, Monitor, Moon, Sun, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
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
import { api, type LoginStart } from './lib/api.ts';
import { formatter } from './lib/format.ts';
import { STRINGS } from './lib/i18n.ts';
import { pick, usePrefs, storage } from './lib/prefs.ts';
import { useOrder } from './lib/useOrder.ts';
import { forceSample, useView } from './lib/useView.ts';
import { useRunning } from './lib/useRunning.ts';
import { Ended } from './Ended.tsx';
import { KeysPanel } from './ConnectStocks.tsx';
import { Overview } from './Overview.tsx';
import { Investments } from './Investments.tsx';
import { Transactions } from './pages/Transactions.tsx';

const PAGES = ['/', '/transactions', '/investments'];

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
  const [page, go] = usePage();

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = `${s.brand} · ${s.title}`;
  }, [lang, s]);

  // Which release this is, for a problem report.
  const [version, setVersion] = useState('');
  const [keysOpen, setKeysOpen] = useState(false);
  const [login, setLogin] = useState<LoginStart | null>(null);
  useEffect(() => {
    void api.loginStart().then(setLogin, () => undefined);
  }, []);
  useEffect(() => {
    void api.version().then(
      (v) => setVersion([v.version, v.commit].filter(Boolean).join(' · ')),
      () => {},
    );
  }, []);

  const { controls, update, ending, quit, restart } = useRunning(reload);
  if (ending) {
    return <Ended ending={ending} s={s} />;
  }

  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;

  return (
    <div className="min-h-dvh pb-20 md:pb-0">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4 sm:px-6">
          {/* On a phone the sample's badge needs the room. */}
          <span className={cn('font-semibold tracking-tight', view?.sample && 'max-sm:sr-only')}>{s.brand}</span>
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
      </header>

      {update && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b bg-muted px-4 py-2 text-sm">
          <span role="status">{s.running.ready(update)}</span>
          <Button variant="outline" size="sm" onClick={() => restart(update)}>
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
      {page === '/transactions' ? (
        forceSample ? (
          <p className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-muted-foreground sm:px-6">{s.tx.sampleOnly}</p>
        ) : (
          <Transactions key={view?.today ?? istanbulToday()} lang={lang} s={s} f={f} today={view?.today ?? istanbulToday()} held={view?.holdings ?? []} onChange={() => void reload()} />
        )
      ) : page === '/investments' && view ? (
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
          <Investments view={view} lang={lang} ccy={chosen && view.display.includes(chosen) ? chosen : view.home} s={s} f={f} figure={figure} onFigure={(v) => set('figure', v)} onCcy={setCcy} onOrder={saveOrder} />
        </main>
      ) : view ? (
        <Overview view={view} now={now} lang={lang} f={f} chosen={chosen} setCcy={setCcy} period={period} setPeriod={(p) => set('period', p)} show={show} setShow={(v) => set('show', v)} open={open} setOpen={setOpen} go={go} onOrder={saveOrder} onKeys={() => setKeysOpen(true)} onChanged={() => void reload()} />
      ) : (
        <main className="mx-auto max-w-7xl px-4 py-6 text-sm text-muted-foreground sm:px-6">{down ? s.down : s.loading}</main>
      )}
      {keysOpen && (
        <div className="mx-auto max-w-7xl px-4 pb-6 sm:px-6">
          <KeysPanel s={s} onChanged={() => void reload()} onClose={() => setKeysOpen(false)} />
        </div>
      )}
      {version && (
        <footer className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 pb-6 text-xs text-muted-foreground tabular-nums sm:px-6">
          <span>
            {s.brand} {version}
          </span>
          <span className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <button
              type="button"
              aria-expanded={keysOpen}
              className="-my-2 rounded-sm py-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:min-h-11"
              onClick={() => setKeysOpen(!keysOpen)}
            >
              {s.keys.title}
            </button>
            {login?.platform && (
              <button
                type="button"
                role="switch"
                aria-checked={login.on}
                className="-my-2 rounded-sm py-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                onClick={() => void api.setLoginStart(!login.on).then(setLogin, () => undefined)}
              >
                {s.loginStart.label(login.platform === 'win32')}: <span className="font-medium text-foreground">{login.on ? s.loginStart.on : s.loginStart.off}</span>
              </button>
            )}
            {controls && (
              <button type="button" className="-my-2 rounded-sm py-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:min-h-11" onClick={quit}>
                {s.running.quit}
              </button>
            )}
          </span>
        </footer>
      )}
    </div>
  );
}
