import type supertest from 'supertest';
import { setTimeout as sleep } from 'node:timers/promises';
import { expect } from 'vitest';

// Upload plików zasobów w testach e2e: rezerwacja, wysłanie do S3 (presigned POST), oczekiwanie
// na przetworzenie w workerze.

export type Upload = { fileId: string; upload: { url: string; fields: Record<string, string> } };
export type Resource = {
  id: string;
  title: string;
  processingStatus: string;
  processingError: string | null;
  extract: { chars: number; truncated: boolean; pages: number | null } | null;
  duplicateOf: string | null;
  file: {
    id: string;
    mime: string;
    sizeBytes: number;
    sha256: string | null;
    status: string;
  } | null;
};

export async function reserve(
  agent: supertest.Agent,
  fileName: string,
  sizeBytes: number,
  contentType = 'application/octet-stream',
): Promise<supertest.Response> {
  return agent.post('/api/v1/resources/uploads').send({ fileName, contentType, sizeBytes });
}

export async function put(
  up: Upload,
  bytes: Uint8Array,
  contentType = 'application/octet-stream',
): Promise<number> {
  const form = new FormData();
  for (const [k, v] of Object.entries(up.upload.fields)) form.append(k, v);
  form.append('file', new Blob([bytes], { type: contentType }));
  return (await fetch(up.upload.url, { method: 'POST', body: form })).status;
}

/** Rezerwacja + upload; zwraca fileId. */
export async function uploaded(
  agent: supertest.Agent,
  fileName: string,
  bytes: Uint8Array,
  contentType = 'application/octet-stream',
): Promise<string> {
  const res = await reserve(agent, fileName, bytes.length, contentType);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const up = res.body as Upload;
  expect(await put(up, bytes, contentType)).toBeLessThan(300);
  return up.fileId;
}

export async function settled(agent: supertest.Agent, id: string): Promise<Resource> {
  for (let i = 0; i < 100; i++) {
    const r = (await agent.get(`/api/v1/resources/${id}`)).body as Resource;
    if (r.processingStatus === 'done' || r.processingStatus === 'failed') return r;
    await sleep(100);
  }
  throw new Error('processing did not finish');
}
