import type { AssetView, EntryView, KeysView, Limits, Order, Targets } from '../../../shared/view.ts';
import { refusal } from './refusals.ts';

const WRITE_WAIT = 10_000;

export interface LoginStart {
  platform: string | null;
  on: boolean;
}

export interface Running {
  controls: boolean;
  update: string | null;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/v1${path}`, init?.method ? { ...init, signal: AbortSignal.timeout(WRITE_WAIT) } : init).catch(() => null);
  // A proxy answers 502 when the app behind it is off, which is the same as no answer.
  if (res === null || res.status === 502) {
    throw new Error(document.documentElement.lang === 'tr' ? 'Sunucuya ulaşılamıyor. Hiçbir şey kaydedilmedi.' : 'Can’t reach the server. Nothing was saved.');
  }
  if (!res.ok) {
    const { error } = (await res.json().catch(() => ({}))) as { error?: string };
    // The ledger names the entry for its log; a person only needs what was wrong.
    const message = (error ?? `The server answered ${res.status}`).replace(/^Entry \S+: /, '');
    throw new Error(refusal(message[0].toUpperCase() + message.slice(1)));
  }
  return res.json() as Promise<T>;
}

export const api = {
  assets: (q: string) => call<AssetView[]>(`/assets?q=${encodeURIComponent(q)}`),
  version: () => call<{ version: string | null; commit: string | null }>('/version'),
  running: () => call<Running>('/running'),
  quit: () => call('/quit', { method: 'POST' }),
  restart: () => call('/restart', { method: 'POST' }),
  loginStart: () => call<LoginStart>('/login-start'),
  setLoginStart: (on: boolean) => call<LoginStart>('/login-start', { method: 'PUT', body: JSON.stringify({ on }) }),
  alpaca: () => call<KeysView>('/alpaca'),
  removeAlpaca: () => call<KeysView>('/alpaca', { method: 'DELETE' }),
  connectAlpaca: (keys: { id: string; secret: string }) => call<KeysView>('/alpaca', { method: 'PUT', body: JSON.stringify(keys) }),
  entries: () => call<EntryView[]>('/entries'),
  addEntry: (entry: Record<string, unknown>) => call('/entries', { method: 'POST', body: JSON.stringify(entry) }),
  editEntry: (id: string, entry: Record<string, unknown>) => call<{ id: string }>(`/entries/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(entry) }),
  setBalance: (balance: { ccy?: string; asset?: string; amount?: number; units?: number; day: string }) => call<{ entry: unknown }>('/balance', { method: 'POST', body: JSON.stringify(balance) }),
  priceOn: (asset: string, day: string) => call<{ price: number | null }>(`/price?asset=${encodeURIComponent(asset)}&day=${day}`),
  heldOn: (asset: string, day: string) => call<{ qty: number }>(`/held?asset=${encodeURIComponent(asset)}&day=${day}`),
  sellableOn: (asset: string, day: string, without?: string) =>
    call<{ qty: number }>(`/sellable?asset=${encodeURIComponent(asset)}&day=${day}${without ? `&without=${encodeURIComponent(without)}` : ''}`),
  setPrice: (price: { asset: string; day: string; price: number }) => call('/price', { method: 'PUT', body: JSON.stringify(price) }),
  clearPrice: (asset: string, day: string) => call(`/price?asset=${encodeURIComponent(asset)}&day=${day}`, { method: 'DELETE' }),
  setUi: (ui: Record<string, string>) => call('/ui', { method: 'PUT', body: JSON.stringify(ui) }),
  setTargets: (targets: Targets) => call('/targets', { method: 'PUT', body: JSON.stringify(targets) }),
  setLimits: (limits: Limits) => call('/limits', { method: 'PUT', body: JSON.stringify(limits) }),
  setOrder: (order: Order) => call('/order', { method: 'PUT', body: JSON.stringify(order) }),
  restoreEntry: (id: string) => call(`/entries/${encodeURIComponent(id)}/restore`, { method: 'POST' }),
  removeEntry: (id: string) => call(`/entries/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
