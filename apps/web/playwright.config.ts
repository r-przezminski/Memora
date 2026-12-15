import { defineConfig } from '@playwright/test';

// Testy przeglądarkowe (faza 4d, D-79) na prawdziwym stacku: docker compose (postgres, redis,
// minio, mailpit) + API (z ../../.env) + front w konfiguracji produkcyjnej przez `ng serve` z proxy
// /api. Przeglądarka: zainstalowany Google Chrome (channel 'chrome'), bez pobierania przeglądarek.
// Wymagania przed uruchomieniem: `docker compose up -d` i `pnpm db:migrate` w katalogu repo.

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e-results/artifacts',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4200',
    channel: 'chrome',
    locale: 'pl-PL',
    timezoneId: 'Europe/Warsaw',
    viewport: { width: 1280, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'corepack pnpm --filter @memora/api start:dev',
      cwd: '../..',
      // Zestaw zakłada kilkanaście kont z jednego IP w kilka minut; limit auth na IP (10/min) testuje
      // e2e API (limits.spec.ts), tutaj tylko by przeszkadzał (D-100).
      env: { RATE_LIMIT_AUTH: '1000' },
      url: 'http://localhost:3000/api/health',
      reuseExistingServer: true,
      timeout: 180_000,
    },
    {
      command: 'npx ng serve --configuration production --port 4200',
      url: 'http://localhost:4200',
      reuseExistingServer: true,
      timeout: 180_000,
    },
  ],
});
