import { useCallback, useRef, useState } from 'react';

export const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Something wrong with one field. It is said under that field, which also gets the focus.
export class FieldError extends Error {
  readonly field: string;
  constructor(field: string, message: string) {
    super(message);
    this.field = field;
  }
}

export interface Wrong {
  field: string;
  message: string;
}

export function useSave<T = string>() {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [done, setDone] = useState<T | null>(null);
  const form = useRef<(HTMLFormElement & HTMLDivElement) | null>(null);

  const reset = useCallback(() => {
    setError('');
    setWrong(null);
    setDone(null);
  }, []);

  const run = async (action: () => Promise<T>) => {
    setSaving(true);
    reset();
    try {
      setDone(await action());
    } catch (e) {
      if (e instanceof FieldError) {
        setWrong({ field: e.field, message: e.message });
        form.current?.querySelector<HTMLElement>(`[name="${e.field}"]`)?.focus();
      } else {
        setError(messageOf(e));
      }
    }
    setSaving(false);
  };

  // What a field needs to be found, marked and explained.
  const field = (name: string) => ({
    name,
    ...(wrong?.field === name ? { 'aria-invalid': true, 'aria-describedby': `${name}-error` } : {}),
  });

  return { form, field, saving, error, wrong, done, run, reset };
}
