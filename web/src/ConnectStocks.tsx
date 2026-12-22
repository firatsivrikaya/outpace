import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Problem } from './bits.tsx';
import { api } from './lib/api.ts';
import type { Strings } from './lib/i18n.ts';
import { useSave } from './lib/useSave.ts';
import type { KeysView } from '../../shared/view.ts';

// The state of this copy's keys. Null until the server says, or when it can't.
export function useKeys() {
  const [keys, setKeys] = useState<KeysView | null>(null);
  useEffect(() => {
    void api.alpaca().then(setKeys, () => undefined);
  }, []);
  return [keys, setKeys] as const;
}

const PRICES_ARRIVE = [2000, 6000];

// Under the ranked list, says why the S&P 500 and the Nasdaq 100 are missing or standing still.
export function IndicesNote({ s, state, listed, onChanged }: { s: Strings; state: KeysView['state']; listed: boolean; onChanged: () => void }) {
  const [connecting, setConnecting] = useState(false);
  // Between the keys being accepted and the next view that says so.
  const [done, setDone] = useState(false);
  useEffect(() => setDone(false), [state]);

  if (!listed && (done || state === 'ok')) {
    return (
      <p role="status" className="pt-2 text-sm text-muted-foreground">
        {s.connect.arriving}
      </p>
    );
  }
  if (done || state === 'ok') {
    return null;
  }
  return (
    <div className="pt-2">
      <p className="text-sm text-muted-foreground">
        {state === 'rejected' ? s.keys.indicesRejected : listed ? s.keys.indicesStopped : s.connect.missing}{' '}
        {!connecting && (
          <button type="button" className="font-medium text-foreground underline underline-offset-2 pointer-coarse:min-h-11" onClick={() => setConnecting(true)}>
            {state === 'rejected' ? s.keys.enterNew : s.connect.open}
          </button>
        )}
      </p>
      {connecting && (
        <ConnectStocks
          s={s}
          onDone={() => {
            setDone(true);
            setConnecting(false);
            // The prices arrive a moment after the keys are accepted.
            for (const wait of PRICES_ARRIVE) {
              setTimeout(onChanged, wait);
            }
          }}
        />
      )}
    </div>
  );
}

type Step = 'idle' | 'replacing' | 'removing';

// Opened from the foot of any page, whatever state the keys are in. The keys themselves are never shown.
export function KeysPanel({ s, onChanged, onClose }: { s: Strings; onChanged: () => void; onClose: () => void }) {
  const [keys, setKeys] = useKeys();
  const [step, setStep] = useState<Step>('idle');
  const { saving, error, done, run, reset } = useSave();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest('section')?.scrollIntoView({ block: 'nearest' });
  }, [keys, step]);

  const changed = (now: KeysView) => {
    setKeys(now);
    setStep('idle');
    onChanged();
    for (const wait of PRICES_ARRIVE) {
      setTimeout(onChanged, wait);
    }
  };
  const remove = () =>
    void run(async () => {
      changed(await api.removeAlpaca());
      return s.keys.removed;
    });
  const go = (next: Step) => {
    reset();
    setStep(next);
  };

  return (
    <section aria-label={s.keys.title} className="w-full max-w-xl scroll-mb-24 space-y-3 rounded-md border bg-card p-4 text-sm text-foreground">
      <div className="flex items-center justify-between gap-3">
        <h2 ref={heading} tabIndex={-1} className="font-medium outline-none">
          {s.keys.title}
        </h2>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          {s.keys.close}
        </Button>
      </div>
      {done && <p role="status">{done}</p>}
      {keys && step !== 'removing' && (
        <>
          {keys.state === 'none' && !done && <p className="text-muted-foreground">{s.connect.hint}</p>}
          {keys.state === 'ok' && <p className="text-muted-foreground">{s.keys.saved}</p>}
          {keys.state === 'rejected' && <Problem>{s.keys.rejected}</Problem>}
          {keys.byHand && <p className="text-muted-foreground">{keys.state === 'none' ? s.keys.ignored : s.keys.byHand}</p>}
        </>
      )}
      {keys && (keys.state === 'none' || step === 'replacing') && (
        <>
          {step === 'replacing' && keys.state === 'ok' && <p className="text-muted-foreground">{s.keys.untilAccepted}</p>}
          <ConnectStocks
            s={s}
            go={keys.state === 'none' ? s.connect.go : s.keys.replace}
            onDone={(now) =>
              void run(async () => {
                changed(now);
                return s.keys.accepted;
              })
            }
          />
        </>
      )}
      {keys && keys.state !== 'none' && step === 'idle' && (
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => go('replacing')}>
            {s.keys.replace}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => go('removing')}>
            {s.keys.remove}
          </Button>
        </div>
      )}
      {step === 'replacing' && (
        <Button type="button" variant="ghost" size="sm" onClick={() => go('idle')}>
          {s.tx.cancel}
        </Button>
      )}
      {step === 'removing' && (
        <>
          <p>{s.keys.confirm}</p>
          <p className="text-muted-foreground">{s.keys.stays}</p>
          {error && <Problem>{error}</Problem>}
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" disabled={saving} onClick={remove}>
              {s.keys.removeNow}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => go('idle')}>
              {s.tx.cancel}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

// Takes the two keys, and keeps them only once Alpaca has accepted them.
export function ConnectStocks({ s, go = s.connect.go, onDone }: { s: Strings; go?: string; onDone: (keys: KeysView) => void }) {
  const [id, setId] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function connect() {
    setBusy(true);
    setError('');
    try {
      onDone(await api.connectAlpaca({ id, secret }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div role="group" aria-label={s.connect.open} className="mt-2 flex flex-col gap-2 rounded-md border p-3">
      <p className="text-xs text-muted-foreground">
        {s.connect.how}{' '}
        <a href="https://alpaca.markets" target="_blank" rel="noreferrer" className="font-medium text-foreground underline underline-offset-2">
          {s.connect.site}
        </a>
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input aria-label={s.connect.id} placeholder={s.connect.id} value={id} onChange={(e) => setId(e.target.value)} autoComplete="off" spellCheck={false} />
        <Input aria-label={s.connect.secret} placeholder={s.connect.secret} type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" />
      </div>
      {error && <Problem className="text-xs">{error}</Problem>}
      <div>
        <Button type="button" size="sm" disabled={busy || id.trim() === '' || secret.trim() === ''} onClick={() => void connect()}>
          {busy ? s.connect.busy : go}
        </Button>
      </div>
    </div>
  );
}
