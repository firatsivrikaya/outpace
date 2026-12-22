import { TriangleAlert } from 'lucide-react';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { hrefOf } from './lib/address.ts';
import type { Wrong } from './lib/useSave.ts';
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

// A page of the app as a real link, so it opens in a new tab the way any link does.
export function PageLink({ to, go, ...props }: { to: string; go: (to: string) => void } & ComponentProps<'a'>) {
  return (
    <a
      {...props}
      href={hrefOf(to)}
      onClick={(e) => {
        if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
          e.preventDefault();
          go(to);
        }
      }}
    />
  );
}

const NOTICEABLE = 300;

// A form's one filled button. It can't be pressed twice, and says it is saving once that takes long enough to notice.
export function Submit({ saving, s, disabled, children, ...props }: { saving: boolean; s: Strings } & ComponentProps<typeof Button>) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!saving) {
      setSlow(false);
      return;
    }
    const timer = setTimeout(() => setSlow(true), NOTICEABLE);
    return () => clearTimeout(timer);
  }, [saving]);
  return (
    <Button type="submit" disabled={saving || disabled} aria-busy={saving} {...props}>
      {slow ? s.tx.saving : children}
    </Button>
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

export function FieldProblem({ wrong, of }: { wrong: Wrong | null; of: string }) {
  return wrong?.field === of ? (
    <p id={`${of}-error`} role="alert" className="mt-1 text-xs text-pretty text-loss">
      {wrong.message}
    </p>
  ) : null;
}

// `of` is the field's name. What is wrong with it is said right under it.
export function Labelled({ label, className, wrong = null, of = '', children }: { label: string; className?: string; wrong?: Wrong | null; of?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label className="block space-y-1 text-xs text-muted-foreground">
        <span className="block">{label}</span>
        {children}
      </label>
      <FieldProblem wrong={wrong} of={of} />
    </div>
  );
}

export function EnterBy({ s, value, onChange }: { s: Strings; value: Enter; onChange: (by: Enter) => void }) {
  return (
    <Labelled label={s.tx.balance.by}>
      <NativeSelect name="by" value={value} onChange={(e) => onChange(e.target.value === 'units' ? 'units' : 'amount')}>
        <option value="amount">{s.tx.fields.amount}</option>
        <option value="units">{s.tx.fields.qty}</option>
      </NativeSelect>
    </Labelled>
  );
}
