import { Button } from '@/components/ui/button';
import type { Strings } from './lib/i18n.ts';
import type { Ending } from './lib/useRunning.ts';

// Takes the page's place while its server is stopping, stopped or starting a new version.
export function Ended({ ending, s }: { ending: Ending; s: Strings }) {
  const [title, note] =
    ending.kind === 'stopped' ? [s.running.stopped, s.running.stoppedNote] : ending.kind === 'starting' ? [s.running.starting(ending.version), s.running.startingNote] : [s.running.failed(ending.version), s.running.failedNote];
  return (
    <main role="status" className="mx-auto max-w-xl px-4 py-16 text-center">
      <h1 className="text-2xl font-semibold tracking-tight text-balance">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{note}</p>
      {ending.kind === 'failed' && (
        <Button className="mt-6" onClick={() => location.reload()}>
          {s.running.back}
        </Button>
      )}
    </main>
  );
}
