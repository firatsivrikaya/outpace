import { useEffect, useState } from 'react';
import { api, type Running } from './api.ts';

const EVERY = 5 * 60_000;
const ASK_AGAIN = 1_000;
const GIVE_UP = 60_000;

export type Ending = { kind: 'stopped' } | { kind: 'starting' | 'failed'; version: string };

const versionNow = () => api.version().then((v) => v.version, () => null);

// Stopping and updating a downloaded copy from its own page. `ending` is set once this server is on its way out.
export function useRunning(onError: () => unknown) {
  const [running, setRunning] = useState<Running>({ controls: false, update: null });
  const [ending, setEnding] = useState<Ending | null>(null);

  useEffect(() => {
    const ask = () => {
      if (!document.hidden) {
        void api.running().then(setRunning, () => undefined);
      }
    };
    ask();
    const id = setInterval(ask, EVERY);
    document.addEventListener('visibilitychange', ask);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', ask);
    };
  }, []);

  const quit = () => void api.quit().then(() => setEnding({ kind: 'stopped' }), onError);

  const restart = async (version: string) => {
    const old = await versionNow();
    await api.restart();
    setEnding({ kind: 'starting', version });
    let wasDown = false;
    for (let waited = 0; waited < GIVE_UP; waited += ASK_AGAIN) {
      await new Promise((resolve) => setTimeout(resolve, ASK_AGAIN));
      const now = await versionNow();
      wasDown ||= now === null;
      if (now !== null && now !== old) {
        break;
      }
      if (now !== null && wasDown) {
        setEnding({ kind: 'failed', version });
        return;
      }
    }
    // The new version's page, or the usual word that the server can't be reached.
    location.reload();
  };

  return { ...running, ending, quit, restart: (version: string) => void restart(version).catch(onError) };
}
