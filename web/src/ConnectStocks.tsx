import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Problem } from './bits.tsx';
import { api } from './lib/api.ts';
import type { Strings } from './lib/i18n.ts';

// Whether this copy has Alpaca keys. Null until the server says, or when it can't.
export function useConnected() {
  const [connected, setConnected] = useState<boolean | null>(null);
  useEffect(() => {
    void api.alpaca().then((a) => setConnected(a.connected), () => undefined);
  }, []);
  return [connected, setConnected] as const;
}

// Stands where the S&P 500 and the Nasdaq 100 would be in the ranked list, until their prices arrive.
export function MissingIndices({ s, onConnected }: { s: Strings; onConnected: () => void }) {
  const [connected, setConnected] = useConnected();
  const [connecting, setConnecting] = useState(false);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <p role="status" className="pt-2 text-sm text-muted-foreground">
        {s.connect.arriving}
      </p>
    );
  }
  if (connected !== false) {
    return null;
  }
  return (
    <div className="pt-2">
      <p className="text-sm text-muted-foreground">
        {s.connect.missing}{' '}
        {!connecting && (
          <button type="button" className="font-medium text-foreground underline underline-offset-2 pointer-coarse:min-h-11" onClick={() => setConnecting(true)}>
            {s.connect.open}
          </button>
        )}
      </p>
      {connecting && (
        <ConnectStocks
          s={s}
          onDone={() => {
            setConnected(true);
            setDone(true);
            // The prices arrive a moment after the keys are accepted.
            for (const wait of [2000, 6000]) {
              setTimeout(onConnected, wait);
            }
          }}
        />
      )}
    </div>
  );
}

// Takes the two keys, and keeps them only once Alpaca has accepted them.
export function ConnectStocks({ s, onDone }: { s: Strings; onDone: () => void }) {
  const [id, setId] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function connect() {
    setBusy(true);
    setError('');
    try {
      await api.connectAlpaca({ id, secret });
      onDone();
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
          {busy ? s.connect.busy : s.connect.go}
        </Button>
      </div>
    </div>
  );
}
