import { defineConfig } from 'tsup';

// Paczka jest neutralna: bez API Node, działa w przeglądarce i na serwerze.
export default defineConfig({
  // Adapter FSRS (ts-fsrs) jako osobny punkt wejścia, żeby nie trafiał do bundla bez potrzeby.
  entry: ['src/index.ts', 'src/fsrs.ts'],
  format: ['esm'],
  platform: 'neutral',
  target: 'es2023',
  dts: true,
  sourcemap: true,
  clean: true,
});
