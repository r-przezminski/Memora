import { defineConfig } from 'vitest/config';

// Dwa projekty: "unit" (czysta logika, bez bazy) i "db" (prawdziwy Postgres przez Testcontainers).
export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['src/**/*.spec.ts', 'test/unit/**/*.spec.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'db',
          include: ['test/db/**/*.spec.ts', 'test/e2e/**/*.spec.ts'],
          globalSetup: ['test/db/global-setup.ts'],
          testTimeout: 60_000,
          hookTimeout: 180_000,
        },
      },
      {
        // Pomiary wydajności (etap 0d): osobno, bo seed trwa i obciąża maszynę. pnpm test:perf
        extends: true,
        test: {
          name: 'perf',
          include: ['test/perf/**/*.spec.ts'],
          globalSetup: ['test/db/global-setup.ts'],
          testTimeout: 600_000,
          hookTimeout: 1_800_000,
        },
      },
    ],
  },
});
