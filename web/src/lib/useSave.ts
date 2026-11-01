import { useCallback, useState } from 'react';

export const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function useSave<T = string>() {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<T | null>(null);

  const reset = useCallback(() => {
    setError('');
    setDone(null);
  }, []);

  const run = async (action: () => Promise<T>) => {
    setSaving(true);
    reset();
    try {
      setDone(await action());
    } catch (e) {
      setError(messageOf(e));
    }
    setSaving(false);
  };

  return { saving, error, done, run, reset };
}
