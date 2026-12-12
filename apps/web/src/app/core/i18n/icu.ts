import { Injectable } from '@angular/core';
import type { TranslocoTranspiler, TranspileParams } from '@jsverse/transloco';

// Minimalny format komunikatów w stylu ICU (D-75) zamiast @messageformat/core (ok. 100 kB):
//   {name}                                   parametr
//   {n, plural, =0 {…} one {# karta} few {# karty} many {# kart} other {# karty}}
//   {g, select, female {…} other {…}}
// Formy liczby mnogiej z Intl.PluralRules przeglądarki (polskie one/few/many/other), "#" =
// liczba w gałęzi. Brakujący parametr → pusty tekst. Nie obsługuje apostrofów ICU ani
// formatów number/date (nie są potrzebne).

type Params = Readonly<Record<string, unknown>>;

/** Indeks nawiasu zamykającego dla `{` na pozycji start (z zagnieżdżeniem) albo -1. */
function closing(text: string, start: number): number {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return i;
  }
  return -1;
}

/** "one {…} few {…}" → mapa wariantów. */
function options(text: string): Map<string, string> {
  const out = new Map<string, string>();
  let i = 0;
  while (i < text.length) {
    const m = /^\s*(=?[\w-]+)\s*\{/.exec(text.slice(i));
    if (!m) break;
    const open = i + m[0].length - 1;
    const close = closing(text, open);
    if (close < 0) break;
    out.set(m[1] ?? '', text.slice(open + 1, close));
    i = close + 1;
  }
  return out;
}

export function formatMessage(
  message: string,
  params: Params,
  locale: string,
  hash?: string,
): string {
  let out = '';
  let i = 0;
  while (i < message.length) {
    const ch = message[i];
    if (ch === '#' && hash !== undefined) {
      out += hash;
      i++;
      continue;
    }
    if (ch !== '{') {
      out += ch;
      i++;
      continue;
    }
    const end = closing(message, i);
    if (end < 0) {
      out += message.slice(i);
      break;
    }
    const body = message.slice(i + 1, end);
    const complex = /^\s*(\w+)\s*,\s*(plural|select)\s*,([\s\S]*)$/.exec(body);
    if (complex) {
      const [, name = '', kind, rest = ''] = complex;
      const variants = options(rest);
      const value = params[name];
      let branch: string | undefined;
      let branchHash: string | undefined;
      if (kind === 'plural') {
        const n = Number(value);
        branchHash = new Intl.NumberFormat(locale).format(n);
        branch =
          variants.get(`=${n}`) ??
          variants.get(new Intl.PluralRules(locale).select(n)) ??
          variants.get('other');
      } else {
        branch = variants.get(String(value)) ?? variants.get('other');
      }
      out += formatMessage(branch ?? '', params, locale, branchHash);
    } else {
      const value = params[body.trim()];
      out += value === undefined || value === null ? '' : String(value);
    }
    i = end + 1;
  }
  return out;
}

/** Transpiler Transloco oparty na formatMessage; język śledzi zmiany aktywnego języka. */
@Injectable()
export class IcuTranspiler implements TranslocoTranspiler {
  private locale = 'pl';

  transpile({ value, params = {} }: TranspileParams): unknown {
    return typeof value === 'string' ? formatMessage(value, params, this.locale) : value;
  }

  onLangChanged(lang: string): void {
    this.locale = lang;
  }

  setLocale(lang: string): this {
    this.locale = lang;
    return this;
  }
}
