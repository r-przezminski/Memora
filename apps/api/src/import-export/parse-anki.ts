import { parseCloze, type NoteTemplate } from '@memora/notes';
import { type CsvLimits, type Delimiter, parseDelimited } from './csv.js';
import { MappingError } from './parse-tabular.js';
import { NoteCollector, splitFolderPath, splitTags, type ParseOutcome } from './parsed.js';
import { htmlToText } from './text.js';

// Eksport Anki „Notes in Plain Text” (D-63). Nagłówki na początku pliku:
//   #separator:tab|comma|semicolon|pipe   #html:true|false
//   #guid column:N  #notetype column:N  #deck column:N  #tags column:N   (kolumny od 1)
// Pozostałe kolumny to pola notatki w kolejności: basic → przód, tył; cloze → tekst, extra.
// guid trafia do external_id ("anki:<guid>"), więc ponowny import tego samego eksportu jest
// idempotentny. HTML upraszczamy do tekstu/Markdown (htmlToText).

const SEPARATORS: Record<string, Delimiter> = { tab: '\t', comma: ',', semicolon: ';', pipe: '|' };

export interface AnkiOutcome extends ParseOutcome {
  readonly headers: Record<string, string>;
}

function templateFor(notetype: string | undefined, firstField: string): NoteTemplate {
  const t = (notetype ?? '').toLowerCase();
  if (t.includes('cloze') || t.includes('luk')) return 'cloze';
  if (t.includes('revers') || t.includes('odwr')) return 'basic_reverse';
  if (notetype === undefined && parseCloze(firstField).length > 0) return 'cloze';
  return 'basic';
}

export function parseAnki(text: string, limits: CsvLimits): AnkiOutcome {
  const headers: Record<string, string> = {};
  const lines = text.split('\n');
  let bodyStart = 0;
  for (const line of lines) {
    const m = /^#([a-z ]+):(.*)$/i.exec(line);
    if (!m) break;
    headers[(m[1] ?? '').trim().toLowerCase()] = (m[2] ?? '').trim();
    bodyStart++;
  }
  const sepName = (headers['separator'] ?? 'tab').toLowerCase();
  const delimiter = SEPARATORS[sepName];
  if (!delimiter)
    throw new MappingError(
      `unsupported Anki separator "${sepName}" (use tab, comma, semicolon or pipe)`,
    );
  const html = (headers['html'] ?? 'false').toLowerCase() === 'true';
  const col = (name: string): number | undefined => {
    const v = headers[`${name} column`];
    if (v === undefined) return undefined;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1) throw new MappingError(`invalid "#${name} column" header`);
    return n - 1;
  };
  const special = {
    guid: col('guid'),
    notetype: col('notetype'),
    deck: col('deck'),
    tags: col('tags'),
  };
  const specialIdx = new Set(Object.values(special).filter((v): v is number => v !== undefined));

  const body = lines.slice(bodyStart).join('\n');
  const records = parseDelimited(body, delimiter, limits);
  const collector = new NoteCollector();
  const clean = (s: string | undefined): string =>
    s === undefined ? '' : html ? htmlToText(s) : s;

  for (const record of records) {
    const row = record.line + bodyStart;
    const fields = record.cells.filter((_, i) => !specialIdx.has(i)).map(clean);
    const pick = (idx: number | undefined) => (idx === undefined ? undefined : record.cells[idx]);
    const first = fields[0] ?? '';
    const template = templateFor(pick(special.notetype), first);
    collector.add(
      row,
      template,
      template === 'cloze'
        ? { text: first, extra: fields[1] || undefined }
        : { front: first, back: fields[1] ?? '' },
      {
        tags: splitTags(pick(special.tags) ?? ''),
        folderPath: splitFolderPath(pick(special.deck) ?? ''),
        externalId: pick(special.guid) ? `anki:${pick(special.guid)}` : null,
      },
    );
  }
  return { ...collector.outcome(), headers };
}
