#!/usr/bin/env node
// Lokalny stack jednym poleceniem (`corepack pnpm dev`):
//  1. usługi z docker compose (Postgres, Redis, MinIO, Mailpit) i bucket MinIO,
//  2. migracje bazy,
//  3. build paczek i API (raz: API i worker dzielą `apps/api/dist`, równoległe `tsc` by się ścigały),
//  4. API, worker i frontend (ng serve) w jednym terminalu, z prefiksami w logach.
// Ctrl+C zatrzymuje wszystkie trzy procesy; kontenery zostają (następny start jest szybszy,
// zatrzymanie: `docker compose stop`). Gdy jeden proces się zakończy, skrypt zamyka pozostałe.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createConnection } from 'node:net';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const API_DIR = join(ROOT, 'apps', 'api');
const WEB_DIR = join(ROOT, 'apps', 'web');
const SERVICES = ['postgres', 'redis', 'minio', 'mailpit'];
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, text) => (color ? `\x1b[${code}m${text}\x1b[0m` : text);

function step(text) {
  console.log(paint('1;36', `\n▸ ${text}`));
}

function fail(text) {
  console.error(paint('31', `✘ ${text}`));
  process.exit(1);
}

/** Polecenie przygotowania; błąd przerywa start. */
function run(cmd, args, cwd = ROOT) {
  const result = spawnSync(cmd, args, { cwd, stdio: 'inherit' });
  if (result.error) fail(`${cmd}: ${result.error.message}`);
  if (result.status !== 0) fail(`${cmd} ${args.join(' ')} → kod ${result.status}`);
}

/** Czy port na localhost jest już zajęty (np. drugi `pnpm dev` albo ręcznie uruchomione API). */
function portInUse(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: '127.0.0.1', port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

if (!existsSync(join(ROOT, '.env'))) {
  fail('brak pliku .env: skopiuj wzorzec (cp .env.example .env) i uruchom ponownie');
}
for (const [port, what] of [
  [3000, 'API'],
  [4200, 'frontend'],
]) {
  if (await portInUse(port)) {
    fail(
      `port ${port} (${what}) jest zajęty: zatrzymaj działające API/frontend albo drugi pnpm dev`,
    );
  }
}

step('Usługi: docker compose (Postgres, Redis, MinIO, Mailpit)');
run('docker', ['compose', 'up', '-d', '--wait', ...SERVICES]);
run('docker', ['compose', 'run', '--rm', 'minio-init']);

step('Migracje bazy');
run('corepack', ['pnpm', 'db:migrate']);

step('Build paczek i API');
run('corepack', ['pnpm', 'build:packages']);
run('corepack', ['pnpm', '--filter', '@memora/api', 'build']);

step('Start: API :3000, worker, frontend :4200 (Ctrl+C zatrzymuje wszystko)');

const nodeArgs = ['--env-file-if-exists=../../.env', '--enable-source-maps'];
const procs = [
  {
    name: 'api',
    code: '34',
    cmd: process.execPath,
    args: [...nodeArgs, 'dist/main.js'],
    cwd: API_DIR,
  },
  {
    name: 'worker',
    code: '35',
    cmd: process.execPath,
    args: [...nodeArgs, 'dist/worker.js'],
    cwd: API_DIR,
  },
  { name: 'web', code: '32', cmd: 'corepack', args: ['pnpm', 'exec', 'ng', 'serve'], cwd: WEB_DIR },
];
const width = Math.max(...procs.map((p) => p.name.length));
let stopping = false;
let exitCode = 0;
let running = procs.length;

for (const p of procs) {
  const label = paint(p.code, `[${p.name.padEnd(width)}]`);
  const child = spawn(p.cmd, p.args, {
    cwd: p.cwd,
    env: { ...process.env, FORCE_COLOR: color ? '1' : '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  p.child = child;
  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on('line', (line) => console.log(`${label} ${line}`));
  }
  child.on('exit', (code, signal) => {
    running -= 1;
    if (!stopping) {
      console.log(
        paint('31', `${label} zakończony (${signal ?? `kod ${code}`}); zatrzymuję pozostałe`),
      );
      exitCode = code || 1;
      stop();
    }
    if (running === 0) {
      console.log(
        paint(
          '2',
          '\nZatrzymane. Kontenery działają dalej (docker compose stop, żeby je wyłączyć).',
        ),
      );
      process.exit(exitCode);
    }
  });
}

function stop() {
  if (stopping) return;
  stopping = true;
  for (const p of procs) if (p.child.exitCode === null) p.child.kill('SIGTERM');
  // Proces, który nie zakończy się sam, zostaje ubity po 10 s.
  setTimeout(() => {
    for (const p of procs) if (p.child.exitCode === null) p.child.kill('SIGKILL');
  }, 10_000).unref();
}

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, stop);

// Podpowiedź, gdy wszystko wstanie.
const ready = setInterval(async () => {
  if (stopping) return clearInterval(ready);
  if ((await portInUse(3000)) && (await portInUse(4200))) {
    clearInterval(ready);
    console.log(
      paint(
        '1;32',
        '\n✔ Gotowe: aplikacja http://localhost:4200 · poczta (Mailpit) http://localhost:8025 · MinIO http://localhost:9001\n',
      ),
    );
  }
}, 1000);
