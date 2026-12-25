import { defineConfig } from '@playwright/test';

// `.e2e.ts` keeps these out of Vitest, which also picks up `*.spec.ts`.
export default defineConfig({ testDir: 'e2e', testMatch: '**/*.e2e.ts' });
