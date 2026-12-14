import { readdirSync, readFileSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// D-99: każdy import kodu uruchomieniowego (src, bez typów) jest zadeklarowaną zależnością
// produkcyjną. W workspace dev-zależności są zainstalowane, więc brak wychodzi dopiero w obrazie
// (pnpm deploy --prod): tak było z uuid i pg.

const root = resolve(import.meta.dirname, '../..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
  dependencies: Record<string, string>;
};

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('runtime dependencies', () => {
  it('every runtime import in src is a production dependency', () => {
    const declared = new Set(Object.keys(pkg.dependencies));
    const builtins = new Set(builtinModules);
    const missing: string[] = [];
    for (const file of files(join(root, 'src'))) {
      const text = readFileSync(file, 'utf8');
      // `import type` i `export type` nie trafiają do JavaScriptu.
      const re =
        /^\s*(?:import|export)\s+(?!type\b)[^'"]*?from\s+['"]([^'".][^'"]*)['"]|import\(\s*['"]([^'".][^'"]*)['"]\s*\)/gm;
      for (const m of text.matchAll(re)) {
        const spec = m[1] ?? m[2] ?? '';
        if (spec.startsWith('node:')) continue;
        const name = spec.startsWith('@')
          ? spec.split('/').slice(0, 2).join('/')
          : (spec.split('/')[0] ?? spec);
        if (!builtins.has(name) && !declared.has(name))
          missing.push(`${name} (${relative(root, file)})`);
      }
    }
    expect([...new Set(missing)]).toEqual([]);
  });
});
