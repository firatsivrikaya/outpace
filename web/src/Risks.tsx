import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { ClassId, Limits, RiskView } from '../../shared/view.ts';
import { api } from './lib/api.ts';
import type { Format } from './lib/format.ts';
import type { Strings } from './lib/i18n.ts';

const FIELDS: (keyof Limits)[] = ['holding', 'cls', 'currency'];

function sentence(r: RiskView, s: Strings, f: Format) {
  const pct = f.pct(r.share, false);
  const name = r.kind === 'class' ? s.classes[r.what as ClassId] : r.kind === 'currency' ? (s.risk.moves[r.what] ?? r.what) : r.what;
  return s.risk[r.kind](name, pct);
}

// Quiet on purpose: this is worth knowing, not an error, and it stays until the portfolio changes.
export function Risks({ risks, s, f }: { risks: RiskView[]; s: Strings; f: Format }) {
  if (risks.length === 0) {
    return null;
  }
  return (
    <section className="space-y-1">
      <h2 className="text-sm font-medium">{s.risk.title}</h2>
      <ul className="space-y-1 text-sm text-muted-foreground">
        {risks.map((r) => (
          <li key={`${r.kind}${r.what}`}>
            {sentence(r, s, f)} {s.risk.limit(f.pct(r.limit, false))}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function LimitsForm({ limits, s, f, onSaved }: { limits: Limits; s: Strings; f: Format; onSaved: () => void }) {
  const [values, setValues] = useState(() => Object.fromEntries(FIELDS.map((k) => [k, f.editable(Math.round(limits[k] * 100))])) as Record<keyof Limits, string>);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setDone(false);
    const parsed = FIELDS.map((k) => f.parse(values[k]));
    if (parsed.some((n) => n === null)) {
      setError(s.update.badNumber);
      return;
    }
    try {
      await api.setLimits(Object.fromEntries(FIELDS.map((k, i) => [k, parsed[i]! / 100])) as unknown as Limits);
      setError('');
      setDone(true);
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    }
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="mt-2 flex flex-wrap items-end gap-3">
      {FIELDS.map((k) => (
        <label key={k} className="block space-y-1">
          <span>{s.risk.fields[k]}</span>
          <Input inputMode="decimal" className="h-8 w-20" value={values[k]} onChange={(e) => setValues((x) => ({ ...x, [k]: e.target.value }))} required />
        </label>
      ))}
      <Button type="submit" variant="outline" size="sm">
        {s.tx.save}
      </Button>
      {done && <span role="status">{s.risk.saved}</span>}
      {error && <span className="text-loss">{error}</span>}
    </form>
  );
}
