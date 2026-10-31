import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'web',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./web/src', import.meta.url)) } },
  build: { outDir: '../dist', emptyOutDir: true },
  server: { proxy: { '/api': process.env.OUTPACE_API ?? 'http://localhost:8790' } },
  // Vite serves from web/, but the tests live in server/ as well.
  test: { root: '.', include: ['{server,web}/**/*.test.ts'], exclude: ['.claude/**','node_modules/**'] },
});
