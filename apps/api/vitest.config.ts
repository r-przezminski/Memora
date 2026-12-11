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
          include: ['test/db/**/*.spec.ts'],
          globalSetup: ['test/db/global-setup.ts'],
          testTimeout: 60_000,
          hookTimeout: 180_000,
        },
      },
    ],
  },
});
