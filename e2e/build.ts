import { rmSync } from 'node:fs';
import type { TestProject } from 'vitest/node';
import { buildWeb } from './app.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    web: string;
  }
}

// One production build for every test file, removed when the run ends.
export default function build(project: TestProject) {
  const dir = buildWeb();
  project.provide('web', dir);
  return () => rmSync(dir, { recursive: true, force: true });
}
