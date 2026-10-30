// Items the user has placed come first, in that order; anything newer keeps its place after them.
export function ordered<T>(items: T[], order: string[], key: (item: T) => string) {
  const rank = new Map(order.map((id, i) => [id, i]));
  const place = (item: T) => rank.get(key(item)) ?? Number.MAX_SAFE_INTEGER;
  return items.map((item, i) => ({ item, i })).sort((a, b) => place(a.item) - place(b.item) || a.i - b.i).map(({ item }) => item);
}

// The list with one id swapped with its neighbour; at either end it stays as it was.
export function moved(ids: string[], id: string, by: -1 | 1) {
  const from = ids.indexOf(id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= ids.length) {
    return ids;
  }
  const next = [...ids];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
