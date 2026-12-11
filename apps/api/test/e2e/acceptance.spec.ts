import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN, linkFrom } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';

// Scenariusz akceptacyjny fazy 1 (specyfikacja, faza 1, pkt 6), w całości przez HTTP:
// rejestracja → weryfikacja maila → logowanie → folder → notatka → karty w kolejce →
// odpowiedź → cofnięcie.

let t: TestApp;

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp();
});

afterAll(async () => {
  await t?.close();
});

describe.skipIf(!e2eAvailable)('phase 1 acceptance scenario', () => {
  it('register → verify → sign in → folder → note → queue → answer → undo', async () => {
    const http = t.agent();
    const email = 'ania@example.test';
    const json = <T>(res: { status: number; body: unknown }, expected: number): T => {
      expect(res.status, JSON.stringify(res.body)).toBe(expected);
      return res.body as T;
    };

    // 1. Rejestracja i weryfikacja maila (link z wiadomości).
    json(
      await http
        .post('/api/auth/sign-up/email')
        .set('origin', ORIGIN)
        .send({ email, password: 'correct horse battery', name: 'Ania' }),
      200,
    );
    const mail = t.mailer.lastTo(email);
    expect(mail).toBeDefined();
    expect((await http.get(linkFrom(mail?.text ?? ''))).status).toBe(302);

    // 2. Logowanie i profil (strefa ustawiona przez użytkownika).
    json(
      await http
        .post('/api/auth/sign-in/email')
        .set('origin', ORIGIN)
        .send({ email, password: 'correct horse battery' }),
      200,
    );
    const me = json<{ email: string; emailVerified: boolean }>(
      await http.patch('/api/v1/me').send({ timezone: 'Europe/Warsaw' }),
      200,
    );
    expect(me).toMatchObject({ email, emailVerified: true });

    // 3. Folder i notatka cloze z dwiema lukami → dwie nowe karty.
    const folder = json<{ id: string }>(
      await http.post('/api/v1/folders').send({ name: 'Biochemia' }),
      201,
    );
    const note = json<{ id: string; cards: { id: string; ord: number; state: string }[] }>(
      await http.post('/api/v1/notes').send({
        template: 'cloze',
        fields: { text: 'Cykl {{c1::Krebsa}} zachodzi w {{c2::mitochondrium}}' },
        folderId: folder.id,
      }),
      201,
    );
    expect(note.cards.map((c) => [c.ord, c.state])).toEqual([
      [0, 'new'],
      [1, 'new'],
    ]);

    // 4. Karty w kolejce (licznik + paczka).
    expect(json<{ new: number }>(await http.get('/api/v1/study/counts'), 200).new).toBe(2);
    const batch = json<{ id: string; queue: string }[]>(await http.get('/api/v1/study/batch'), 200);
    expect(batch.map((c) => c.id).sort()).toEqual(note.cards.map((c) => c.id).sort());
    expect(batch.every((c) => c.queue === 'new')).toBe(true);

    // 5. Podgląd przycisków i odpowiedź „Good”.
    const card = note.cards[0]?.id as string;
    const preview = json<Record<string, { state: string }>>(
      await http.get(`/api/v1/cards/${card}/preview`),
      200,
    );
    expect(Object.keys(preview).sort()).toEqual(['1', '2', '3', '4']);
    const logId = uuidv7();
    const answer = json<{ duplicate: boolean; card: { state: string } }>(
      await http
        .post('/api/v1/study/answer')
        .send({
          cardId: card,
          logId,
          rating: 3,
          reviewedAt: new Date().toISOString(),
          durationMs: 4200,
        }),
      200,
    );
    expect(answer).toMatchObject({ duplicate: false, card: { state: 'learning' } });
    // rodzeństwo (druga luka) odłożone do końca dnia → kolejka nowych pusta
    const afterAnswer = json<{ new: number; learning: number; doneToday: { new: number } }>(
      await http.get('/api/v1/study/counts'),
      200,
    );
    expect(afterAnswer).toMatchObject({ new: 0, learning: 1, doneToday: { new: 1 } });

    // Lista kart z filtrem po folderze pokazuje nowy stan.
    const list = json<{ items: { id: string; state: string }[] }>(
      await http
        .post('/api/v1/cards/query')
        .send({
          filter: {
            v: 1,
            target: 'card',
            where: { field: 'folder', cond: 'in', value: [folder.id] },
          },
        }),
      200,
    );
    expect(list.items.find((c) => c.id === card)?.state).toBe('learning');

    // 6. Cofnięcie: stan karty, odłożenie rodzeństwa i liczniki wracają.
    expect(
      json<{ state: string; reps: number }>(
        await http.post('/api/v1/study/undo').send({ logId }),
        200,
      ),
    ).toMatchObject({ state: 'new', reps: 0 });
    expect(
      json<{ new: number; learning: number; doneToday: { new: number } }>(
        await http.get('/api/v1/study/counts'),
        200,
      ),
    ).toMatchObject({
      new: 2,
      learning: 0,
      doneToday: { new: 0 },
    });
  });
});
