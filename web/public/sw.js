// Keeps the app and the last numbers on this device, so it opens when the computer can't be reached. The server always
// goes first: a saved copy is only ever a fallback, and the page says when one is showing.
const SHELL = 'outpace-shell-1';
const DATA = 'outpace-data-1';
const SAVED = ['/api/v1/view', '/api/v1/entries'];
// Waits this long for a page and for numbers. A sleeping computer doesn't refuse, it just never answers.
const PAGE_WAIT = 3_000;
const DATA_WAIT = 6_000;

const assetsIn = (html) => [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);

// A new build brings new file names, so the old files go with the old page.
async function keepShell(res) {
  const cache = await caches.open(SHELL);
  const html = await res.clone().text();
  const old = await cache.match('/');
  if (old && (await old.text()) === html) {
    return;
  }
  for (const key of await cache.keys()) {
    if (new URL(key.url).pathname.startsWith('/assets/')) {
      await cache.delete(key);
    }
  }
  await cache.put('/', res);
  await cache.addAll(assetsIn(html));
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    fetch('/').then((res) => {
      if (res.ok) {
        return keepShell(res);
      }
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const current = [SHELL, DATA];
      await Promise.all((await caches.keys()).filter((key) => !current.includes(key)).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

async function page(event) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(event.request.url, { signal: AbortSignal.timeout(PAGE_WAIT) });
    if (res.ok) {
      event.waitUntil(keepShell(res.clone()));
      return res;
    }
    return (await cache.match('/')) ?? res;
  } catch (e) {
    const kept = await cache.match('/');
    if (kept) {
      return kept;
    }
    throw e;
  }
}

async function file(request) {
  const cache = await caches.open(SHELL);
  const kept = await cache.match(request);
  if (kept) {
    return kept;
  }
  const res = await fetch(request);
  if (res.ok) {
    await cache.put(request, res.clone());
  }
  return res;
}

const stamped = async (res) => {
  const headers = new Headers(res.headers);
  headers.set('X-Saved-At', String(Date.now()));
  return new Response(await res.clone().blob(), { status: 200, headers });
};

async function numbers(request, path) {
  const cache = await caches.open(DATA);
  let res = null;
  try {
    res = await fetch(request, { signal: AbortSignal.timeout(DATA_WAIT) });
    if (res.ok) {
      await cache.put(path, await stamped(res));
      return res;
    }
    // Unchanged numbers are still fresh numbers.
    if (res.status === 304) {
      const kept = await cache.match(path);
      if (kept) {
        await cache.put(path, await stamped(kept));
      }
      return res;
    }
    if (res.status < 500) {
      return res;
    }
  } catch (e) {
    const kept = await cache.match(path);
    if (kept) {
      return kept;
    }
    throw e;
  }
  return (await cache.match(path)) ?? res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) {
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(page(event));
  } else if (SAVED.includes(url.pathname)) {
    event.respondWith(numbers(request, url.pathname));
  } else if (url.pathname.startsWith('/assets/')) {
    event.respondWith(file(request));
  }
});
