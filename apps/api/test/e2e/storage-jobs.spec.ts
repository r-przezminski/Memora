import { Injectable, type OnModuleInit } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JobsService, type UserJobData } from '../../src/jobs/jobs.module.js';
import { StorageService } from '../../src/storage/storage.service.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';

// Etap 2a: magazyn S3 (MinIO z Testcontainers) i kolejki BullMQ z wyłącznością per użytkownik.

interface ProbeData extends UserJobData {
  readonly n: number;
}

/** Sonda kolejki "export": zapisuje przebiegi i mierzy współbieżność per użytkownik. */
@Injectable()
class ProbeJobs implements OnModuleInit {
  static runs: { userId: string; n: number; start: number; end: number }[] = [];
  static active = new Map<string, number>();
  static maxPerUser = 0;

  constructor(private readonly jobs: JobsService) {}

  onModuleInit(): void {
    this.jobs.register<ProbeData>('export', async (data) => {
      const now = (ProbeJobs.active.get(data.userId) ?? 0) + 1;
      ProbeJobs.active.set(data.userId, now);
      ProbeJobs.maxPerUser = Math.max(ProbeJobs.maxPerUser, now);
      const start = Date.now();
      await sleep(250);
      ProbeJobs.active.set(data.userId, (ProbeJobs.active.get(data.userId) ?? 1) - 1);
      ProbeJobs.runs.push({ userId: data.userId, n: data.n, start, end: Date.now() });
    });
  }
}

let t: TestApp;
let storage: StorageService;

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp({ extraProviders: [ProbeJobs] });
  storage = t.app.get(StorageService);
});

afterAll(async () => {
  await t?.close();
});

async function postUpload(
  url: string,
  fields: Record<string, string>,
  body: Blob,
): Promise<Response> {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append('file', body); // plik musi być ostatnim polem formularza
  return fetch(url, { method: 'POST', body: form });
}

describe.skipIf(!e2eAvailable)('storage (MinIO)', () => {
  it('presigned POST upload → head → presigned GET download', async () => {
    const userId = uuidv7();
    const key = storage.keyFor(userId, 'imports', uuidv7());
    const content = 'front,back\nQ,A\n';
    const upload = await storage.presignUpload(key, 'text/csv', 1024);
    const res = await postUpload(
      upload.url,
      upload.fields,
      new Blob([content], { type: 'text/csv' }),
    );
    expect(res.status).toBeLessThan(300);
    expect(await storage.head(key)).toMatchObject({
      size: content.length,
      contentType: 'text/csv',
    });

    const dl = await storage.presignDownload(key, 'eksport żółć.csv');
    const got = await fetch(dl.url);
    expect(got.status).toBe(200);
    expect(await got.text()).toBe(content);
    expect(got.headers.get('content-disposition')).toBe('attachment; filename="eksport_____.csv"');
  });

  it('upload policy rejects too large files and other keys', async () => {
    const userId = uuidv7();
    const key = storage.keyFor(userId, 'imports', uuidv7());
    const upload = await storage.presignUpload(key, 'text/csv', 10);
    const tooBig = await postUpload(
      upload.url,
      upload.fields,
      new Blob(['x'.repeat(11)], { type: 'text/csv' }),
    );
    expect(tooBig.status).toBe(400);
    expect(await storage.head(key)).toBeNull();

    const otherKey = await postUpload(
      upload.url,
      { ...upload.fields, key: storage.keyFor(uuidv7(), 'imports', uuidv7()) },
      new Blob(['x'], { type: 'text/csv' }),
    );
    expect(otherKey.status).toBe(403);
  });

  it('streaming write and read', async () => {
    const key = storage.keyFor(uuidv7(), 'exports', uuidv7());
    await storage.write(key, Buffer.from('{"formatVersion":1}'), 'application/json');
    const chunks: Buffer[] = [];
    for await (const chunk of await storage.read(key))
      chunks.push(Buffer.from(chunk as Uint8Array));
    expect(Buffer.concat(chunks).toString()).toBe('{"formatVersion":1}');
    await storage.remove(key);
    expect(await storage.head(key)).toBeNull();
  });
});

describe.skipIf(!e2eAvailable)('job queues (BullMQ)', () => {
  it('runs one job per user at a time, other users in parallel; duplicate jobIds run once', async () => {
    const jobs = t.app.get(JobsService);
    const u1 = uuidv7();
    const u2 = uuidv7();
    const dup = uuidv7();
    await jobs.enqueue<ProbeData>('export', dup, { userId: u1, n: 1 });
    await jobs.enqueue<ProbeData>('export', dup, { userId: u1, n: 1 }); // ten sam jobId: zignorowany
    await jobs.enqueue<ProbeData>('export', uuidv7(), { userId: u1, n: 2 });
    await jobs.enqueue<ProbeData>('export', uuidv7(), { userId: u1, n: 3 });
    await jobs.enqueue<ProbeData>('export', uuidv7(), { userId: u2, n: 1 });

    for (let i = 0; i < 100 && ProbeJobs.runs.length < 4; i++) await sleep(100);
    expect(ProbeJobs.runs).toHaveLength(4);
    expect(ProbeJobs.maxPerUser).toBe(1);
    const u1Runs = ProbeJobs.runs.filter((r) => r.userId === u1).sort((a, b) => a.start - b.start);
    expect(u1Runs.map((r) => r.n).sort()).toEqual([1, 2, 3]);
    u1Runs
      .slice(1)
      .forEach((run, i) => expect(run.start).toBeGreaterThanOrEqual(u1Runs[i]?.end ?? Infinity));
    // u2 nie czekał na wszystkie zadania u1
    const u2Run = ProbeJobs.runs.find((r) => r.userId === u2);
    expect(u2Run?.start ?? Infinity).toBeLessThan(u1Runs.at(-1)?.start ?? -Infinity);
  });
});
