import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { AssetView } from '../../../shared/view.ts';
import { api } from '../lib/api.ts';
import type { Lang, Strings } from '../lib/i18n.ts';

export function Assets({ lang, s }: { lang: Lang; s: Strings }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<AssetView[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => {
      api
        .assets(q)
        .then((list) => {
          setFound(list);
          setFailed(false);
        })
        .catch(() => setFailed(true));
    }, 150);
    return () => clearTimeout(id);
  }, [q]);

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">{s.assets.title}</h1>
      <Card>
        <CardHeader>
          <CardTitle>{s.assets.search}</CardTitle>
          <CardDescription>{s.assets.note}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={s.assets.placeholder} aria-label={s.assets.search} />
          {failed ? (
            <p className="text-sm text-loss">{s.down}</p>
          ) : found.length === 0 ? (
            <p className="text-sm text-muted-foreground">{s.assets.none}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{s.assets.ticker}</TableHead>
                  <TableHead>{s.assets.name}</TableHead>
                  <TableHead className="text-right">{s.assets.market}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {found.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-medium">{a.symbol}</TableCell>
                    <TableCell className="whitespace-normal text-muted-foreground">{a.names[lang]}</TableCell>
                    <TableCell className="text-right">
                      <Badge variant="outline" className="text-muted-foreground">
                        {a.market}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
