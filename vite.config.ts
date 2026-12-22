import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// The page's font is asked for with the page, not after its styles, so text doesn't change shape as it loads.
const preloadFont: Plugin = {
  name: 'preload-font',
  transformIndexHtml: {
    order: 'post',
    handler: (_html, { bundle }) =>
      Object.keys(bundle ?? {})
        .filter((file) => /geist-latin-wght-normal.*\.woff2$/.test(file))
        .map((file) => ({ tag: 'link', attrs: { rel: 'preload', href: `/${file}`, as: 'font', type: 'font/woff2', crossorigin: '' }, injectTo: 'head' as const })),
  },
};

export default defineConfig({
  root: 'web',
  plugins: [react(), tailwindcss(), preloadFont],
  resolve: { alias: { '@': fileURLToPath(new URL('./web/src', import.meta.url)) } },
  build: { outDir: '../dist', emptyOutDir: true },
  server: { proxy: { '/api': process.env.OUTPACE_API ?? 'http://localhost:8790' } },
  // Vite serves from web/, but the tests live in server/ as well.
  test: { root: '.', include: ['{server,web}/**/*.test.ts'], exclude: ['.claude/**','node_modules/**'] },
});
