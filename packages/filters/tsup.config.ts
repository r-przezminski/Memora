import { defineConfig } from 'tsup';

// Paczka jest neutralna: bez API Node, działa w przeglądarce i na serwerze.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  platform: 'neutral',
  target: 'es2023',
  dts: true,
  sourcemap: true,
  clean: true,
});
