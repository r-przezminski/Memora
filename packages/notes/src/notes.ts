// Notatki → karty (D-44). Czyste funkcje współdzielone przez API (zapis) i web (podgląd kart).
//   basic          {front, back}     → karta ord 0
//   basic_reverse  {front, back}     → karty ord 0 (przód→tył) i 1 (tył→przód)
//   cloze          {text, extra?}    → karta na każdy numer luki N: ord = N − 1
// Składnia luki: {{cN::odpowiedź}} albo {{cN::odpowiedź::podpowiedź}}; ta sama liczba N = jedna karta.

export const NOTE_TEMPLATES = ['basic', 'basic_reverse', 'cloze'] as const;
export type NoteTemplate = (typeof NOTE_TEMPLATES)[number];

export const MAX_FIELD_LENGTH = 100_000;
export const MAX_CLOZE_NUMBER = 999;

export interface BasicFields {
  readonly front: string;
  readonly back: string;
}

export interface ClozeFields {
  readonly text: string;
  readonly extra?: string;
}

export type NoteFields = BasicFields | ClozeFields;

export interface FieldIssue {
  readonly path: string;
  readonly message: string;
}

export interface Cloze {
  /** Numer luki (1–999). */
  readonly n: number;
  readonly answer: string;
  readonly hint?: string;
}

// Odpowiedź nie może zawierać "}}" ani "::" (separator podpowiedzi); podpowiedź nie może zawierać "}}".
const CLOZE_RE = /\{\{c(\d+)::((?:(?!::|\}\}).)*?)(?:::((?:(?!\}\}).)*?))?\}\}/gs;

/** Wszystkie luki w tekście (w kolejności wystąpienia). */
export function parseCloze(text: string): Cloze[] {
  const out: Cloze[] = [];
  for (const m of text.matchAll(CLOZE_RE)) {
    const n = Number(m[1]);
    const hint = m[3];
    out.push({ n, answer: m[2] ?? '', ...(hint !== undefined && hint !== '' ? { hint } : {}) });
  }
  return out;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  Object.getPrototypeOf(v) === Object.prototype;

function checkText(
  issues: FieldIssue[],
  obj: Record<string, unknown>,
  key: string,
  opts: { required: boolean; nonEmpty: boolean },
): void {
  const v = obj[key];
  const path = `fields.${key}`;
  if (v === undefined) {
    if (opts.required) issues.push({ path, message: 'required' });
    return;
  }
  if (typeof v !== 'string') issues.push({ path, message: 'must be a string' });
  else if (opts.nonEmpty && v.trim() === '') issues.push({ path, message: 'must not be empty' });
  else if (v.length > MAX_FIELD_LENGTH)
    issues.push({ path, message: `must be at most ${MAX_FIELD_LENGTH} characters` });
}

/** Walidacja pól dla szablonu. Pusta lista = poprawne. */
export function validateNoteFields(template: NoteTemplate, fields: unknown): FieldIssue[] {
  const issues: FieldIssue[] = [];
  if (!isObject(fields)) return [{ path: 'fields', message: 'must be an object' }];
  const allowed = template === 'cloze' ? ['text', 'extra'] : ['front', 'back'];
  for (const key of Object.keys(fields)) {
    if (!allowed.includes(key))
      issues.push({ path: `fields.${key}`, message: `unknown field for template ${template}` });
  }
  if (template === 'cloze') {
    checkText(issues, fields, 'text', { required: true, nonEmpty: true });
    checkText(issues, fields, 'extra', { required: false, nonEmpty: false });
    if (typeof fields['text'] === 'string' && issues.length === 0) {
      const clozes = parseCloze(fields['text']);
      if (clozes.length === 0)
        issues.push({
          path: 'fields.text',
          message: 'must contain at least one cloze, e.g. {{c1::answer}}',
        });
      for (const c of clozes) {
        if (!Number.isInteger(c.n) || c.n < 1 || c.n > MAX_CLOZE_NUMBER) {
          issues.push({
            path: 'fields.text',
            message: `cloze number must be between 1 and ${MAX_CLOZE_NUMBER} (got c${c.n})`,
          });
        } else if (c.answer.trim() === '') {
          issues.push({ path: 'fields.text', message: `cloze c${c.n} has an empty answer` });
        }
      }
    }
  } else {
    checkText(issues, fields, 'front', { required: true, nonEmpty: true });
    checkText(issues, fields, 'back', { required: true, nonEmpty: false });
  }
  return issues;
}

/** Numery kart (ord), które notatka powinna mieć. Zakłada poprawne pola (validateNoteFields). */
export function cardOrdinals(template: NoteTemplate, fields: NoteFields): number[] {
  switch (template) {
    case 'basic':
      return [0];
    case 'basic_reverse':
      return [0, 1];
    case 'cloze':
      return [...new Set(parseCloze((fields as ClozeFields).text).map((c) => c.n - 1))].sort(
        (a, b) => a - b,
      );
  }
}

export interface CardSides {
  readonly front: string;
  readonly back: string;
}

/**
 * Treść stron karty (tekst/Markdown, bez renderowania). Dla cloze: na przodzie luka N jest
 * zakryta ("[…]" albo "[podpowiedź]"), pozostałe luki pokazują odpowiedź; na odwrocie wszystkie
 * odpowiedzi plus pole extra.
 */
export interface CardSidesOptions {
  /**
   * Odwrót karty cloze: odpowiedź bieżącej luki pogrubiona w Markdown (**odpowiedź**), żeby było
   * widać, o którą lukę chodziło (D-80). Pozostałe luki jako zwykły tekst.
   */
  readonly markAnswer?: boolean;
}

export function cardSides(
  template: NoteTemplate,
  fields: NoteFields,
  ord: number,
  options: CardSidesOptions = {},
): CardSides {
  if (template !== 'cloze') {
    const f = fields as BasicFields;
    return template === 'basic_reverse' && ord === 1
      ? { front: f.back, back: f.front }
      : { front: f.front, back: f.back };
  }
  const f = fields as ClozeFields;
  const n = ord + 1;
  const front = f.text.replace(CLOZE_RE, (_m, num: string, answer: string, hint?: string) =>
    Number(num) === n ? `[${hint && hint !== '' ? hint : '…'}]` : answer,
  );
  const answers = f.text.replace(CLOZE_RE, (_m, num: string, answer: string) =>
    options.markAnswer && Number(num) === n && answer.trim() !== '' ? `**${answer}**` : answer,
  );
  return { front, back: f.extra && f.extra.trim() !== '' ? `${answers}\n\n${f.extra}` : answers };
}

// ---------------------------------------------------------------------------
// Wykrywanie duplikatów (D-63)
// ---------------------------------------------------------------------------

/** Normalizacja do porównań: bez diakrytyków (także ł/Ł), małe litery, zwinięte białe znaki. */
export function normalizeForDedupe(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[łŁ]/g, 'l')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Klucz duplikatu notatki: szablon + znormalizowane pole główne (przód albo tekst cloze).
 * Ta sama treść z inną wielkością liter, diakrytykami czy spacjami daje ten sam klucz.
 * Wynik ma najwyżej 255 znaków (limit kolumny notes.dedupe_key).
 */
export function dedupeKey(template: NoteTemplate, fields: NoteFields): string {
  const primary =
    template === 'cloze' ? (fields as ClozeFields).text : (fields as BasicFields).front;
  return `${template}:${normalizeForDedupe(primary)}`.slice(0, 255);
}
