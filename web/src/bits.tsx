import { cn } from '@/lib/utils';
import type { Freshness as State } from '../../shared/view.ts';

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
