import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { NativeSelect } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { Freshness as State } from '../../shared/view.ts';
import type { Strings } from './lib/i18n.ts';
import type { Enter } from './lib/price.ts';

const DOT: Record<State, string> = {
  live: 'bg-gain',
  pending: 'bg-muted-foreground/50',
  stale: 'bg-warn',
  failed: 'bg-loss',
};

export function Freshness({ state, label, className }: { state: State; label: string; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs text-muted-foreground', className)}>
      <span className={cn('size-1.5 shrink-0 rounded-full', DOT[state])} aria-hidden />
      {label}
    </span>
  );
}

export function Signed({ value, text, className }: { value: number; text: string; className?: string }) {
  return <span className={cn(value < -0.0005 ? 'text-loss' : value > 0.0005 ? 'text-gain' : undefined, className)}>{text}</span>;
}

// A failed save says so out loud, as a successful one already does.
export function Problem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p role="alert" className={cn('text-loss', className)}>
      {children}
    </p>
  );
}

export function Warning({ children }: { children: ReactNode }) {
  return (
    <Alert className="border-warn-border bg-warn-bg text-foreground">
      <TriangleAlert className="text-warn" />
      <AlertDescription className="text-foreground">{children}</AlertDescription>
    </Alert>
  );
}

export function Labelled({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={`block space-y-1 text-xs text-muted-foreground ${className ?? ''}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

export function EnterBy({ s, value, onChange }: { s: Strings; value: Enter; onChange: (by: Enter) => void }) {
  return (
    <Labelled label={s.tx.balance.by}>
      <NativeSelect value={value} onChange={(e) => onChange(e.target.value === 'units' ? 'units' : 'amount')}>
        <option value="amount">{s.tx.fields.amount}</option>
        <option value="units">{s.tx.fields.qty}</option>
      </NativeSelect>
    </Labelled>
  );
}
