import { Component, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';

export class Crash extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) {
      return this.props.children;
    }
    const tr = document.documentElement.lang === 'tr';
    return (
      <main className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-sm text-muted-foreground">{tr ? 'Bir şeyler ters gitti. Verileriniz güvende.' : 'Something went wrong. Your data is safe.'}</p>
        <Button className="mt-4" onClick={() => location.reload()}>
          {tr ? 'Yeniden yükle' : 'Reload'}
        </Button>
      </main>
    );
  }
}
