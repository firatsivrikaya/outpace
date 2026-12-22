import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { View } from '../../../shared/view.ts';
import { Problem } from '../bits.tsx';
import { KeysCard } from '../ConnectStocks.tsx';
import { api, type LoginStart } from '../lib/api.ts';
import type { Format } from '../lib/format.ts';
import type { Strings } from '../lib/i18n.ts';
import { useSave } from '../lib/useSave.ts';
import { LimitsForm } from '../Risks.tsx';
import { TargetsForm } from '../Targets.tsx';

interface Props {
  // Null until prices arrive. The keys and this copy can be changed without it.
  view: View | null;
  s: Strings;
  f: Format;
  // Only on the computer a downloaded copy runs on.
  onQuit: (() => void) | null;
  onChanged: () => void;
}

export function Settings({ view, s, f, onQuit, onChanged }: Props) {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">{s.settings.title}</h1>
      <KeysCard s={s} onChanged={onChanged} />
      {view && !view.sample && (
        <>
          <Section title={s.targets.title} note={s.settings.targets}>
            <TargetsForm allocation={view.allocation} targets={view.targets} s={s} f={f} onSaved={onChanged} />
          </Section>
          <Section title={s.risk.limits} note={s.settings.limits}>
            <LimitsForm limits={view.limits} s={s} f={f} onSaved={onChanged} />
          </Section>
        </>
      )}
      <ThisCopy s={s} onQuit={onQuit} />
    </main>
  );
}

function Section({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <Card className="gap-4">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{note}</CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </section>
  );
}

function ThisCopy({ s, onQuit }: { s: Strings; onQuit: (() => void) | null }) {
  const [version, setVersion] = useState('');
  const [login, setLogin] = useState<LoginStart | null>(null);
  const { saving, error, run } = useSave<void>();
  useEffect(() => {
    void api.version().then((v) => setVersion([v.version, v.commit].filter(Boolean).join(' · ')), () => undefined);
    void api.loginStart().then(setLogin, () => undefined);
  }, []);
  const start = (on: boolean) => void run(async () => setLogin(await api.setLoginStart(on)));

  return (
    <section aria-label={s.brand}>
      <Card className="gap-4">
        <CardHeader>
          <CardTitle>{s.brand}</CardTitle>
          <CardDescription className="tabular-nums">{version && s.settings.version(version)}</CardDescription>
        </CardHeader>
        {(login?.platform || onQuit) && (
          <CardContent className="space-y-4 text-sm">
            {login?.platform && (
              <div className="flex items-center justify-between gap-4">
                <span>{s.loginStart.label(login.platform === 'win32')}</span>
                <ToggleGroup type="single" size="sm" variant="outline" disabled={saving} value={login.on ? 'on' : 'off'} onValueChange={(v) => v && start(v === 'on')} aria-label={s.loginStart.label(login.platform === 'win32')}>
                  <ToggleGroupItem value="on" className="px-3">
                    {s.loginStart.on}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="off" className="px-3">
                    {s.loginStart.off}
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
            )}
            {error && <Problem>{error}</Problem>}
            {onQuit && (
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">{s.settings.quitNote}</span>
                <Button type="button" variant="outline" size="sm" onClick={onQuit}>
                  {s.running.quit}
                </Button>
              </div>
            )}
          </CardContent>
        )}
      </Card>
    </section>
  );
}
