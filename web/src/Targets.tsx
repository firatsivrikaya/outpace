import { useState, type FormEvent } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CLASSES, type AllocationView, type Ccy, type ClassId, type Targets as Saved } from '../../shared/view.ts';
import { Labelled, Problem, Submit } from './bits.tsx';
import { api } from './lib/api.ts';
import type { Format } from './lib/format.ts';
import type { Strings } from './lib/i18n.ts';
import { useUnsaved } from './lib/unsaved.ts';
import { FieldError, useSave } from './lib/useSave.ts';

const CLOSE_ENOUGH = 0.005;

interface Props {
  allocation: AllocationView[];
  targets: Saved;
  ccy: Ccy;
  s: Strings;
  f: Format;
}

export function Targets({ allocation, targets, ccy, s, f }: Props) {
  if (Object.keys(targets).length === 0) {
    return null;
  }
  const step = (a: AllocationView) => {
    if (Math.abs(a.target - a.share) < CLOSE_ENOUGH) {
      return <span className="text-muted-foreground">{s.targets.onTarget}</span>;
    }
    const amount = f.money(Math.abs(a.toBuy[ccy]), ccy);
    return a.toBuy[ccy] > 0 ? s.targets.buy(amount) : s.targets.sell(amount);
  };
  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>{s.targets.title}</CardTitle>
        <CardDescription>{s.targets.note}</CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        <Table className="tabular-nums">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-6">{s.targets.cls}</TableHead>
              <TableHead className="text-right">{s.targets.now}</TableHead>
              <TableHead className="text-right">{s.targets.target}</TableHead>
              <TableHead className="pr-6 text-right whitespace-normal">{s.targets.change}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {allocation.map((a) => (
              <TableRow key={a.cls} className="hover:bg-transparent">
                <TableCell className="pl-6 font-medium whitespace-normal">{s.classes[a.cls]}</TableCell>
                <TableCell className="text-right">{f.pct(a.share, false)}</TableCell>
                <TableCell className="text-right">{f.pct(a.target, false)}</TableCell>
                <TableCell className="pr-6 text-right whitespace-normal">{step(a)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

interface FormProps {
  allocation: AllocationView[];
  targets: Saved;
  s: Strings;
  f: Format;
  onSaved: () => void;
}

export function TargetsForm({ allocation, targets, s, f, onSaved }: FormProps) {
  const [values, setValues] = useState(() => Object.fromEntries(CLASSES.map((c) => [c, targets[c] ? f.editable(Math.round(targets[c] * 1000) / 10) : ''])) as Record<ClassId, string>);
  const { form, field, saving, error, wrong, done, run, reset } = useSave<true>();
  const [typed, setTyped] = useState(false);
  useUnsaved(typed);
  const parsed = CLASSES.map((c) => (values[c].trim() === '' ? 0 : f.parse(values[c])));
  const total = parsed.reduce<number>((sum, n) => sum + (n ?? 0), 0);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const bad = CLASSES.find((_, i) => parsed[i] === null);
      if (bad) {
        throw new FieldError(bad, s.update.badNumber);
      }
      if (total !== 0 && Math.abs(total - 100) > 1e-6) {
        throw new Error(s.targets.sum);
      }
      await api.setTargets(Object.fromEntries(CLASSES.map((c, i) => [c, parsed[i]! / 100])));
      setTyped(false);
      onSaved();
      return true;
    });
  };
  return (
    <form
      ref={form}
      noValidate
      onSubmit={submit}
      onChange={() => {
        setTyped(true);
        reset();
      }}
      className="space-y-3">
      <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-4">
        {CLASSES.map((c) => (
          <Labelled key={c} label={s.targets.field(s.classes[c])} wrong={wrong} of={c}>
            <Input
              {...field(c)}
              inputMode="decimal"
              autoComplete="off"
              className="h-8"
              placeholder={s.targets.today(f.pct(allocation.find((a) => a.cls === c)?.share ?? 0, false))}
              value={values[c]}
              onChange={(e) => setValues((x) => ({ ...x, [c]: e.target.value }))}
            />
          </Labelled>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Submit saving={saving} s={s} size="sm">
          {s.tx.save}
        </Submit>
        <span className="text-xs text-muted-foreground tabular-nums">{s.targets.total(f.pct(total / 100, false))}</span>
        {done && <span role="status" className="text-sm text-muted-foreground">{s.targets.saved}</span>}
        {error && <Problem className="text-sm">{error}</Problem>}
      </div>
    </form>
  );
}
