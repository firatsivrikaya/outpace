import { useEffect, useState } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { ImportPreview } from '../../../shared/view.ts';
import { api } from '../lib/api.ts';
import type { Strings } from '../lib/i18n.ts';

export function Import({ s, onChange }: { s: Strings; onChange: () => void }) {
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const [imported, setImported] = useState(0);

  const refresh = () =>
    api
      .entries()
      .then((list) => setImported(list.filter((e) => e.broker === 'midas').length))
      .catch(() => setError(s.down));
  useEffect(() => void refresh(), []);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const choose = (file: File | undefined) => {
    setPreview(null);
    setDone(null);
    if (file) {
      void run(async () => {
        const content = await file.text();
        setText(content);
        setPreview(await api.previewMidas(content));
      });
    }
  };

  const blocked = !preview || preview.entries === 0 || preview.unknown.length > 0 || preview.unrecognised > 0;

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">{s.imp.title}</h1>
      <Card>
        <CardHeader>
          <CardTitle>{s.imp.choose}</CardTitle>
          <CardDescription>{s.imp.note}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Input type="file" accept=".csv,text/csv" aria-label={s.imp.choose} onChange={(e) => choose(e.target.files?.[0])} />
          {preview && (
            <div className="space-y-3 text-sm">
              <h2 className="font-medium">{s.imp.preview}</h2>
              <ul className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
                {Object.entries(preview.kinds).map(([k, n]) => (
                  <li key={k} className="flex justify-between gap-2">
                    <span className="text-muted-foreground">{s.tx.kinds[k as keyof typeof s.tx.kinds]}</span>
                    <span className="tabular-nums">{n}</span>
                  </li>
                ))}
              </ul>
              <p className="text-muted-foreground">{s.imp.summary(preview.entries, preview.skipped)}</p>
              {preview.unknown.length > 0 && <p className="text-loss">{s.imp.unknown(preview.unknown.join(', '))}</p>}
              {preview.unrecognised > 0 && <p className="text-loss">{s.imp.unrecognised(preview.unrecognised)}</p>}
              <Alert>
                <AlertTitle>{s.imp.consentTitle}</AlertTitle>
                <AlertDescription>{s.imp.consent}</AlertDescription>
              </Alert>
              <Button
                disabled={busy || blocked}
                onClick={() =>
                  void run(async () => {
                    const { entries } = await api.importMidas(text);
                    setDone(entries);
                    setPreview(null);
                    await refresh();
                    onChange();
                  })
                }
              >
                {s.imp.commit(preview.entries)}
              </Button>
            </div>
          )}
          {done !== null && <p className="text-sm">{s.imp.done(done)}</p>}
          {error && <p className="text-sm text-loss">{error}</p>}
        </CardContent>
      </Card>
      {imported > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{s.imp.undoTitle}</CardTitle>
            <CardDescription>{s.imp.undoNote(imported)}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                if (window.confirm(s.imp.undoConfirm)) {
                  void run(async () => {
                    await api.undoMidas();
                    await refresh();
                    onChange();
                  });
                }
              }}
            >
              {s.imp.undo}
            </Button>
          </CardContent>
        </Card>
      )}
    </main>
  );
}
