import type { ReactNode } from 'react';

export const CCYS = ['TRY', 'USD', 'EUR'];

export function Labelled({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={`block space-y-1 text-xs text-muted-foreground ${className ?? ''}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}
