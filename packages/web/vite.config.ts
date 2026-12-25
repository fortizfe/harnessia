import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Shipped inside the `harnessia` package, next to the command that serves it.
  build: { outDir: '../cli/dist/web', emptyOutDir: true, license: true },
});
