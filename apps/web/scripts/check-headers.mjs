// Zgodność nagłówków bezpieczeństwa (D-93): `ng serve` w konfiguracji produkcyjnej (angular.json,
// testy Playwright) musi wysyłać dokładnie to, co wylicza security-headers.mts dla stacku
// lokalnego. `--write` aktualizuje angular.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { LOCAL_HEADER_OPTIONS, webSecurityHeaders } from '../security-headers.mts';

const path = new URL('../angular.json', import.meta.url);
const config = JSON.parse(readFileSync(path, 'utf8'));
const serve = config.projects.web.architect.serve.configurations.production;
const expected = webSecurityHeaders(LOCAL_HEADER_OPTIONS);

if (process.argv.includes('--write')) {
  serve.headers = expected;
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
  console.log('angular.json: headers written');
} else if (JSON.stringify(serve.headers ?? null) !== JSON.stringify(expected)) {
  console.error(
    'angular.json serve:production headers differ from security-headers.mts (run: node scripts/check-headers.mjs --write)',
  );
  process.exit(1);
} else {
  console.log(`headers ok (${Object.keys(expected).length} headers)`);
}
