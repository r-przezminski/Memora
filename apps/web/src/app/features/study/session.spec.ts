import { BATCH, REFILL_AT, StudySession, type SessionDeps } from './session';
import { intervalLabel } from './intervals';
import {
  cramSource,
  parseSource,
  sourceParam,
  sourceQuery,
  type AnswerBody,
  type StudyCard,
} from './study-types';

const card = (id: string, noteId = id, state: StudyCard['state'] = 'new'): StudyCard => ({
  id,
  noteId,
  ord: 0,
  state,
  due: '2026-12-12T10:00:00.000Z',
  queue: state === 'new' ? 'new' : state === 'review' ? 'review' : 'learning',
  template: 'basic',
  fields: { front: id, back: 'x' },
  sourceResourceId: null,
  sourceAnchor: null,
  sourceReveal: 'after_answer',
});

function deps(batches: StudyCard[][], over: Partial<SessionDeps> = {}) {
  const sent: AnswerBody[] = [];
  const pending = new Set<string>();
  const d: SessionDeps & { sent: AnswerBody[]; pending: Set<string>; calls: number } = {
    sent,
    pending,
    calls: 0,
    fetchBatch: async () => {
      d.calls++;
      return batches.shift() ?? [];
    },
    submit: async (a) => {
      sent.push(a);
    },
    isPending: (id) => pending.has(id),
    mode: 'scheduled',
    burySiblings: true,
    ...over,
  };
  return d;
}

describe('StudySession', () => {
  it('shows cards in order, requires reveal, and sends answers with a fresh UUIDv7 logId', async () => {
    let t = 1_000_000;
    const d = deps([[card('a'), card('b')]], { now: () => new Date(t) });
    const s = new StudySession(d);
    await s.start();
    expect(s.current()?.id).toBe('a');
    expect(await s.rate(3)).toBeNull(); // bez odsłonięcia nie można ocenić
    s.reveal();
    t += 4200;
    const answer = await s.rate(3);
    expect(answer).toMatchObject({ cardId: 'a', rating: 3, mode: 'scheduled', durationMs: 4200 });
    expect(answer?.logId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(s.current()?.id).toBe('b');
    expect(s.revealed()).toBe(false);
    expect(d.sent).toHaveLength(1);
  });

  it('refills below the threshold, skips cards with pending answers, finishes when the server has nothing', async () => {
    const first = Array.from({ length: REFILL_AT }, (_, i) => card(`c${i}`));
    const d = deps([first, [card('c0'), card('p'), card('n1')], []]);
    d.pending.add('p');
    const s = new StudySession(d);
    await s.start();
    expect(d.calls).toBe(1);
    s.reveal();
    await s.rate(3); // zostaje 9 < REFILL_AT → dociąganie
    await s.refill();
    expect(s.queue().map((c) => c.id)).toContain('n1');
    expect(s.queue().map((c) => c.id)).not.toContain('p');
    // c0 oceniona, ale partię pobrano przed potwierdzeniem odpowiedzi → serwer mógł podać stary stan
    expect(s.queue().filter((c) => c.id === 'c0')).toHaveLength(0);
    while (s.current()) {
      s.reveal();
      await s.rate(3);
    }
    await s.refill();
    expect(s.done()).toBe(true);
    expect(BATCH).toBe(30);
  });

  it('buries siblings of the answered note in scheduled mode only', async () => {
    const batch = [card('a1', 'n'), card('x'), card('a2', 'n'), card('a3', 'n', 'learning')];
    const s = new StudySession(deps([batch, []]));
    await s.start();
    s.reveal();
    await s.rate(2);
    expect(s.queue().map((c) => c.id)).toEqual(['x', 'a3']); // nauka (learning) nie jest odkładana

    const cram = new StudySession(deps([[card('a1', 'n'), card('a2', 'n')]], { mode: 'cram' }));
    await cram.start();
    cram.reveal();
    const answer = await cram.rate(1);
    expect(answer?.mode).toBe('cram');
    expect(cram.queue().map((c) => c.id)).toEqual(['a2']);
    expect(cram.exhausted()).toBe(true); // cram: jedna partia
  });

  it('restore puts the card and its buried siblings back first, only for the last answer', async () => {
    const s = new StudySession(deps([[card('a1', 'n'), card('b'), card('a2', 'n')], []]));
    await s.start();
    s.reveal();
    await s.rate(3);
    expect(s.queue().map((c) => c.id)).toEqual(['b']);
    const first = s.lastAnswered();
    s.reveal();
    await s.rate(3);
    if (first) s.restore(first); // nie ostatnia: bez zmian
    expect(s.answered()).toHaveLength(2);
    const last = s.lastAnswered();
    if (last) s.restore(last);
    expect(s.queue().map((c) => c.id)).toEqual(['b']);
    const again = s.lastAnswered();
    if (again) s.restore(again);
    expect(s.queue().map((c) => c.id)).toEqual(['a1', 'a2', 'b']);
    expect(s.revealed()).toBe(false);
    expect(s.answered()).toHaveLength(0);
  });

  it('rating does not wait for the network', async () => {
    let release: () => void = () => undefined;
    const d = deps([[card('a'), card('b')], []], {
      submit: () => new Promise<void>((r) => (release = r)),
    });
    const s = new StudySession(d);
    await s.start();
    s.reveal();
    const answer = await s.rate(3); // wysyłka wisi, a ocena się kończy
    expect(answer?.cardId).toBe('a');
    expect(s.current()?.id).toBe('b');
    release();
  });
});

describe('StudySession: cards confirmed before the batch request may come back', () => {
  it('a learning card answered and confirmed earlier returns from a later batch', async () => {
    let t = 0;
    // partia 2: pobrana zaraz po ocenie, przed potwierdzeniem → karta odrzucona (stary stan);
    // partia 3: po potwierdzeniu → karta wraca
    const d = deps(
      [[card('a', 'a', 'learning')], [card('a', 'a', 'learning')], [card('a', 'a', 'learning')]],
      {
        now: () => new Date(t),
      },
    );
    const s = new StudySession(d);
    await s.start();
    s.reveal();
    t = 1000;
    await s.rate(1); // potwierdzona w t=1000
    t = 5000;
    await s.refill();
    expect(s.current()).toBeNull();
    await s.checkAgain(); // zapytanie po potwierdzeniu → serwer zna odpowiedź → karta może wrócić
    expect(s.current()?.id).toBe('a');
  });
});

describe('study helpers', () => {
  it('source parameters round trip', () => {
    const id = '01a26958-e57c-7437-9b32-795e87706c17';
    for (const raw of ['all', `folder:${id}`, `saved:${id}`])
      expect(sourceParam(parseSource(raw))).toBe(raw);
    expect(parseSource('folder:nie-uuid')).toEqual({ kind: 'all' });
    expect(sourceQuery({ kind: 'folder', id })).toEqual({ folderId: id });
    expect(cramSource({ kind: 'folder', id }).filter).toMatchObject({ target: 'card' });
    expect(cramSource({ kind: 'saved', id })).toEqual({ savedFilterId: id });
  });

  it('interval labels', () => {
    const now = new Date('2026-12-12T10:00:00Z');
    const at = (ms: number) => new Date(now.getTime() + ms).toISOString();
    expect(intervalLabel(at(30_000), now, 'en')).toBe('1m');
    expect(intervalLabel(at(10 * 60_000), now, 'en')).toBe('10m');
    expect(intervalLabel(at(5 * 3_600_000), now, 'en')).toBe('5h');
    expect(intervalLabel(at(4 * 86_400_000), now, 'en')).toBe('~4d');
    expect(intervalLabel(at(4 * 86_400_000), now, 'pl').replace(/\s/g, ' ')).toBe('~4 d.');
  });
});
