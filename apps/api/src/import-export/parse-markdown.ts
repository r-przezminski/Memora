import { parseCloze } from '@memora/notes';
import { CsvLimitError } from './csv.js';
import { NoteCollector, cleanTag, type ParseOutcome } from './parsed.js';

// Markdown w składni Obsidian Spaced Repetition (D-63):
//   Przód :: Tył                 → basic         (jedna linia; " :: " ze spacjami)
//   Przód ::: Tył                → basic_reverse (jedna linia)
//   przód…\n?\ntył…              → basic         (wieloliniowo; ?? → basic_reverse)
//   akapit z {{cN::…}}           → cloze
//   #tag                         → tag notatki (nagłówki "# Tytuł" nie są tagami)
// Notatki oddziela pusta linia. Nagłówki i zwykły tekst są pomijane (licznik skipped), nie są
// błędami. Bloki kodu ``` nie dzielą akapitu i nie są czytane jako fiszki jednoliniowe.

interface Block {
  readonly start: number;
  readonly lines: { text: string; no: number; inFence: boolean }[];
}

const HEADING = /^#{1,6}\s/;
const TAG = /(^|\s)#([\p{L}\p{N}_\-/]+)/gu;
const SINGLE_REVERSE = /^(.+?)\s:::\s(.+)$/;
const SINGLE_BASIC = /^(.+?)\s::\s(.+)$/;

function blocks(text: string): Block[] {
  const out: Block[] = [];
  let current: Block | null = null;
  let inFence = false;
  text.split('\n').forEach((line, i) => {
    const no = i + 1;
    const fenceToggle = /^\s*```/.test(line);
    if (!inFence && !fenceToggle && line.trim() === '') {
      if (current) out.push(current);
      current = null;
      return;
    }
    current ??= { start: no, lines: [] };
    current.lines.push({ text: line, no, inFence: inFence || fenceToggle });
    if (fenceToggle) inFence = !inFence;
  });
  if (current) out.push(current);
  return out;
}

function extractTags(text: string): { text: string; tags: string[] } {
  const tags: string[] = [];
  const stripped = text.replace(TAG, (_m, lead: string, tag: string) => {
    const t = cleanTag(tag);
    if (t) tags.push(t);
    return lead;
  });
  return { text: stripped.replace(/[ \t]+$/gm, '').trim(), tags };
}

export function parseMarkdown(text: string, maxNotes: number): ParseOutcome {
  const collector = new NoteCollector();
  const guard = () => {
    if (collector.notes.length + collector.errorCount > maxNotes) {
      throw new CsvLimitError(`more than ${maxNotes} notes`, 0);
    }
  };

  for (const block of blocks(text)) {
    const content = block.lines.filter((l) => l.inFence || !HEADING.test(l.text));
    if (content.length === 0) {
      collector.skipped++;
      continue;
    }

    // 1. Notatka wieloliniowa z separatorem ? / ??
    const sepIdx = content.findIndex(
      (l) => !l.inFence && (l.text.trim() === '?' || l.text.trim() === '??'),
    );
    if (sepIdx >= 0) {
      const sep = content[sepIdx]?.text.trim();
      const front = extractTags(
        content
          .slice(0, sepIdx)
          .map((l) => l.text)
          .join('\n'),
      );
      const back = extractTags(
        content
          .slice(sepIdx + 1)
          .map((l) => l.text)
          .join('\n'),
      );
      collector.add(
        block.start,
        sep === '??' ? 'basic_reverse' : 'basic',
        { front: front.text, back: back.text },
        { tags: [...front.tags, ...back.tags] },
      );
      guard();
      continue;
    }

    // 2. Akapit z lukami → cloze
    const whole = content.map((l) => l.text).join('\n');
    if (parseCloze(whole).length > 0) {
      const { text: clozeText, tags } = extractTags(whole);
      collector.add(block.start, 'cloze', { text: clozeText }, { tags });
      guard();
      continue;
    }

    // 3. Fiszki jednoliniowe (każda linia osobno)
    let found = 0;
    for (const line of content) {
      if (line.inFence) continue;
      const { text: lineText, tags } = extractTags(line.text);
      const reverse = SINGLE_REVERSE.exec(lineText);
      const basic = reverse ? null : SINGLE_BASIC.exec(lineText);
      const m = reverse ?? basic;
      if (!m) continue;
      found++;
      collector.add(
        line.no,
        reverse ? 'basic_reverse' : 'basic',
        { front: m[1] ?? '', back: m[2] ?? '' },
        { tags },
      );
      guard();
    }
    if (found === 0) collector.skipped++;
  }
  return collector.outcome();
}
