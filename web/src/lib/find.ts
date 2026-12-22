import type { EntryView } from '../../../shared/view.ts';
import { fold } from '../../../shared/fold.ts';
import type { Format } from './format.ts';
import type { Strings } from './i18n.ts';

export interface Wanted {
  text: string;
  kind: EntryView['kind'] | '';
}

// Entries of the chosen type that hold every word typed, in their ticker, name, type, currency or date. Amounts are
// left out, so a search can't tell anyone what the hidden ones are.
export function find(entries: EntryView[], { text, kind }: Wanted, names: Map<string, string>, s: Strings, f: Format) {
  const words = fold(text).split(/\s+/).filter(Boolean);
  return entries.filter((e) => {
    if (kind && e.kind !== kind) {
      return false;
    }
    const asset = ('asset' in e && e.asset) || '';
    const about = fold([asset.replace(':', ' '), names.get(asset), s.tx.kinds[e.kind], e.ccy, 'from' in e ? e.from : '', e.day, f.date(e.day)].join(' '));
    return words.every((word) => about.includes(word));
  });
}
