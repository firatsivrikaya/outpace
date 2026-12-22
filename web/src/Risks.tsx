import { useState, type FormEvent } from 'react';
import { Input } from '@/components/ui/input';
import type { Limits, RiskView } from '../../shared/view.ts';
import { Labelled, Problem, Submit } from './bits.tsx';
import { api } from './lib/api.ts';
import type { Format } from './lib/format.ts';
import type { Strings } from './lib/i18n.ts';
import { useUnsaved } from './lib/unsaved.ts';
import { FieldError, useSave } from './lib/useSave.ts';

const FIELDS: (keyof Limits)[] = ['holding', 'cls', 'currency'];

function sentence(r: RiskView, s: Strings, f: Format) {
  const pct = f.pct(r.share, false);
  const name = r.kind === 'class' ? s.classes[r.what] : r.kind === 'currency' ? (s.risk.moves[r.what] ?? r.what) : r.what;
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
  const { form, field, saving, error, wrong, done, run, reset } = useSave<true>();
  const [typed, setTyped] = useState(false);
  useUnsaved(typed);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const share = (k: keyof Limits) => {
        const n = f.parse(values[k]);
        if (n === null) {
          throw new FieldError(k, s.update.badNumber);
        }
        return n / 100;
      };
      await api.setLimits({ holding: share('holding'), cls: share('cls'), currency: share('currency') });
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
        {FIELDS.map((k) => (
          <Labelled key={k} label={s.risk.fields[k]} wrong={wrong} of={k}>
            <Input {...field(k)} inputMode="decimal" autoComplete="off" className="h-8" value={values[k]} onChange={(e) => setValues((x) => ({ ...x, [k]: e.target.value }))} required />
          </Labelled>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Submit saving={saving} s={s} size="sm">
          {s.tx.save}
        </Submit>
        {done && <span role="status" className="text-sm text-muted-foreground">{s.risk.saved}</span>}
        {error && <Problem className="text-sm">{error}</Problem>}
      </div>
    </form>
  );
}
