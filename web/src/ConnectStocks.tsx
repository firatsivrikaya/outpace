import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Labelled, Problem } from './bits.tsx';
import { api } from './lib/api.ts';
import type { Strings } from './lib/i18n.ts';
import { useUnsaved } from './lib/unsaved.ts';
import { FieldError, useSave } from './lib/useSave.ts';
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

// On Settings, whatever state the keys are in. The keys themselves are never shown.
export function KeysCard({ s, onChanged }: { s: Strings; onChanged: () => void }) {
  const [keys, setKeys] = useKeys();
  const [step, setStep] = useState<Step>('idle');
  const { saving, error, done, run, reset } = useSave();
  const heading = useRef<HTMLHeadingElement>(null);
  // A step takes away the button that was pressed, so focus moves to the heading. Opening the page leaves it alone.
  const acted = useRef(false);
  useEffect(() => {
    if (acted.current) {
      heading.current?.focus({ preventScroll: true });
    }
  }, [keys, step]);

  const changed = (now: KeysView) => {
    acted.current = true;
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
    acted.current = true;
    reset();
    setStep(next);
  };

  // Unknown while the server can't be reached, and then there is nothing to offer.
  if (!keys) {
    return null;
  }
  return (
    <section aria-label={s.keys.title}>
      <Card className="gap-2">
        <CardHeader>
          <CardTitle ref={heading} tabIndex={-1} className="outline-none">
            {s.keys.title}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {done && <p role="status">{done}</p>}
          {step !== 'removing' && (
            <>
              {keys.state === 'none' && !done && <p className="text-muted-foreground">{s.connect.hint}</p>}
              {keys.state === 'ok' && <p className="text-muted-foreground">{s.keys.saved}</p>}
              {keys.state === 'rejected' && <Problem>{s.keys.rejected}</Problem>}
              {keys.byHand && <p className="text-muted-foreground">{keys.state === 'none' ? s.keys.ignored : s.keys.byHand}</p>}
            </>
          )}
          {(keys.state === 'none' || step === 'replacing') && (
            <>
              {step === 'replacing' && keys.state === 'ok' && <p className="text-muted-foreground">{s.keys.untilAccepted}</p>}
              <ConnectStocks
                s={s}
                go={keys.state === 'none' ? s.connect.go : s.keys.replace}
                onCancel={step === 'replacing' ? () => go('idle') : undefined}
                onDone={(now) =>
                  void run(async () => {
                    changed(now);
                    return s.keys.accepted;
                  })
                }
              />
            </>
          )}
          {keys.state !== 'none' && step === 'idle' && (
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => go('replacing')}>
                {s.keys.replace}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => go('removing')}>
                {s.keys.remove}
              </Button>
            </div>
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
        </CardContent>
      </Card>
    </section>
  );
}

// Takes the two keys, and keeps them only once Alpaca has accepted them.
export function ConnectStocks({ s, go = s.connect.go, onCancel, onDone }: { s: Strings; go?: string; onCancel?: (() => void) | undefined; onDone: (keys: KeysView) => void }) {
  const [id, setId] = useState('');
  const [secret, setSecret] = useState('');
  const { form, field, saving, error, wrong, run, reset } = useSave<void>();
  useUnsaved(id.trim() !== '' || secret.trim() !== '');

  const connect = () =>
    void run(async () => {
      if (id.trim() === '') {
        throw new FieldError('key-id', s.connect.paste);
      }
      if (secret.trim() === '') {
        throw new FieldError('key-secret', s.connect.paste);
      }
      onDone(await api.connectAlpaca({ id, secret }));
    });

  return (
    <div
      ref={form}
      role="group"
      aria-label={s.connect.open}
      className="mt-2 flex flex-col gap-3 rounded-md border p-3"
      onChange={reset}
      // It can sit inside another form, which Enter would otherwise save.
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
          e.preventDefault();
          connect();
        }
      }}
    >
      <p className="text-xs text-muted-foreground">
        {s.connect.how}{' '}
        <a href="https://alpaca.markets" target="_blank" rel="noreferrer" className="font-medium text-foreground underline underline-offset-2">
          {s.connect.site}
        </a>
      </p>
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <Labelled label={s.connect.id} wrong={wrong} of="key-id">
          <Input {...field('key-id')} value={id} onChange={(e) => setId(e.target.value)} autoComplete="off" spellCheck={false} />
        </Labelled>
        <Labelled label={s.connect.secret} wrong={wrong} of="key-secret">
          <Input {...field('key-secret')} type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" />
        </Labelled>
      </div>
      {error && <Problem className="text-xs">{error}</Problem>}
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={saving} aria-busy={saving} onClick={connect}>
          {saving ? s.connect.busy : go}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            {s.tx.cancel}
          </Button>
        )}
      </div>
    </div>
  );
}
