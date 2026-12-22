import { createContext, useContext, useEffect } from 'react';

const CHANGED = 'outpace:unsaved';
const forms = new Set<object>();

export const anyUnsaved = () => forms.size > 0;

// A form with something typed in it says so here. Closing the tab then asks first, as only the browser can.
export function useUnsaved(typed: boolean) {
  useEffect(() => {
    if (!typed) {
      return;
    }
    const form = {};
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    forms.add(form);
    addEventListener('beforeunload', ask);
    return () => {
      forms.delete(form);
      removeEventListener('beforeunload', ask);
      dispatchEvent(new Event(CHANGED));
    };
  }, [typed]);
}

export function useWhenSaved(done: () => void) {
  useEffect(() => {
    const check = () => !anyUnsaved() && done();
    addEventListener(CHANGED, check);
    return () => removeEventListener(CHANGED, check);
  }, [done]);
}

// Runs an action that would throw away what was typed, after asking when there is something to lose.
export type Guard = (action: () => void) => void;
export const GuardContext = createContext<Guard>((action) => action());
export const useGuard = () => useContext(GuardContext);
