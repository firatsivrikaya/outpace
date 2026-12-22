// Choices the address may carry from page to page. Everything else in it belongs to the page it was set on.
const EVERYWHERE = ['sample', 'lang', 'theme', 'period', 'show', 'figure', 'ccy'];

const written = (q: URLSearchParams) => {
  const text = q.toString().replace(/=(?=&|$)/g, '');
  return text ? `?${text}` : '';
};

export function hrefOf(page: string) {
  const now = new URLSearchParams(location.search);
  return page + written(new URLSearchParams([...now].filter(([key]) => EVERYWHERE.includes(key))));
}

export const inAddress = (key: string) => new URLSearchParams(location.search).get(key);

// Puts what the page shows in the address, so a reload or a shared link opens the same thing. An empty value leaves.
export function setAddress(changes: Record<string, string | string[] | null>) {
  const q = new URLSearchParams(location.search);
  for (const [key, value] of Object.entries(changes)) {
    q.delete(key);
    for (const v of [value ?? []].flat()) {
      if (v) {
        q.append(key, v);
      }
    }
  }
  const to = location.pathname + written(q) + location.hash;
  if (to !== location.pathname + location.search + location.hash) {
    history.replaceState(null, '', to);
  }
}
