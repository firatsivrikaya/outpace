import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { BenchmarkView, Ccy, KeysView, Period } from '../../shared/view.ts';
import { Signed } from './bits.tsx';
import { IndicesNote } from './ConnectStocks.tsx';
import type { Format } from './lib/format.ts';
import type { Lang, Strings } from './lib/i18n.ts';

interface Props {
  benchmarks: BenchmarkView[];
  value: number;
  ccy: Ccy;
  period: Exclude<Period, 'd'>;
  lang: Lang;
  s: Strings;
  f: Format;
  keys: KeysView | undefined;
  onChanged: () => void;
}

export function Race({ benchmarks, value, ccy, period, lang, s, f, keys, onChanged }: Props) {
  const others = benchmarks.flatMap((b) => {
    const worth = b.worth[ccy];
    return worth === null ? [] : [{ id: b.id, name: b.names[lang], worth }];
  });
  if (others.length === 0) {
    return null;
  }
  const rows = [...others, { id: 'you', name: s.chart.value, worth: value }].sort((a, b) => b.worth - a.worth);
  const behind = rows.filter((r) => r.id !== 'you' && r.worth > value).map((r) => r.name);
  const verdict = s.race.verdict(others.length - behind.length, others.length, new Intl.ListFormat(lang).format(behind));
  return (
    <section className="max-w-xl space-y-1">
      <h2 className="text-sm font-medium">{s.race.title[period]}</h2>
      <p className="text-sm text-muted-foreground">{verdict}</p>
      <Table className="tabular-nums">
        <TableHeader>
          <TableRow className="text-xs hover:bg-transparent">
            <TableHead className="pl-2">
              <span className="sr-only">{s.race.option}</span>
            </TableHead>
            <TableHead className="text-right font-normal text-muted-foreground">{s.race.have}</TableHead>
            <TableHead className="pr-2 text-right font-normal text-muted-foreground">{s.race.gap}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => {
            const you = r.id === 'you';
            return (
              <TableRow key={r.id} className={you ? 'bg-muted font-semibold hover:bg-muted' : 'hover:bg-transparent'}>
                <TableCell className="pl-2 whitespace-normal">{r.name}</TableCell>
                <TableCell className="text-right">{f.money(r.worth, ccy)}</TableCell>
                <TableCell className="pr-2 text-right">{you ? '' : <Signed value={value - r.worth} text={f.gain(value - r.worth, ccy)} />}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {keys && <IndicesNote s={s} state={keys.state} listed={benchmarks.some((b) => b.id === 'spx')} onChanged={onChanged} />}
    </section>
  );
}
