import { latestNative, waitForExport, type ExportJob } from './account-data';

const job = (
  status: ExportJob['status'],
  format: ExportJob['format'] = 'native_json',
): ExportJob => ({
  id: `id-${format}-${status}`,
  format,
  status,
  filter: null,
  report: null,
  error: null,
  createdAt: '2026-12-13T10:00:00.000Z',
  updatedAt: '2026-12-13T10:00:00.000Z',
  finishedAt: status === 'done' ? '2026-12-13T10:00:05.000Z' : null,
});

describe('waitForExport', () => {
  it('polls until the export finishes', async () => {
    const states = [job('queued'), job('running'), job('done')];
    let calls = 0;
    const sleeps: number[] = [];
    const result = await waitForExport(async () => states[Math.min(calls++, 2)] as ExportJob, {
      intervalMs: 250,
      sleep: async (ms) => void sleeps.push(ms),
    });
    expect(result.status).toBe('done');
    expect(calls).toBe(3);
    expect(sleeps).toEqual([250, 250]);
  });

  it('stops on failure and on timeout', async () => {
    expect((await waitForExport(async () => job('failed'))).status).toBe('failed');
    const slow = await waitForExport(async () => job('running'), {
      timeoutMs: 0,
      sleep: async () => undefined,
    });
    expect(slow.status).toBe('running');
  });
});

describe('latestNative', () => {
  it('picks the newest native export and ignores other formats', () => {
    expect(latestNative([job('done', 'csv'), job('running'), job('done')])?.status).toBe('running');
    expect(latestNative([job('done', 'csv')])).toBeNull();
  });
});
