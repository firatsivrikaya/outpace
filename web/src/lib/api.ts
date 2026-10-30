import type { AssetView, EntryView, ImportPreview } from '../../../shared/view.ts';

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/v1${path}`, init);
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(body.error ?? `The server answered ${res.status}`);
  }
  return body;
}

export const api = {
  assets: (q: string) => call<AssetView[]>(`/assets?q=${encodeURIComponent(q)}`),
  entries: () => call<EntryView[]>('/entries'),
  addEntry: (entry: Record<string, unknown>) => call('/entries', { method: 'POST', body: JSON.stringify(entry) }),
  removeEntry: (id: string) => call(`/entries/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  previewMidas: (text: string) => call<ImportPreview>('/import/midas/preview', { method: 'POST', body: text }),
  importMidas: (text: string) => call<{ entries: number }>('/import/midas', { method: 'POST', body: text }),
  undoMidas: () => call('/import/midas', { method: 'DELETE' }),
};
