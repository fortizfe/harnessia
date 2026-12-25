import { defineConfig } from 'vite';

export default defineConfig({
  // One self-contained file: the published package installs with no dependencies.
  // `license` keeps the notices of the bundled libraries in the package.
  build: { ssr: 'src/main.ts', target: 'node22', license: true },
  ssr: { noExternal: true },
});
