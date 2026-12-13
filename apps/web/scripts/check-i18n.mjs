// Spójność tłumaczeń (D-78): te same klucze w każdym języku oraz etykiety dla wszystkiego, co
// edytor filtrów wyprowadza z rejestru pól (pola, wartości enumów, operatory, kotwice dat).
// Słowniki modułów (zakresy Transloco, D-86: public/i18n/<moduł>/<lang>.json) też muszą mieć
// te same klucze we wszystkich językach.
// Uruchamiane w `pnpm test`; błąd przy brakach.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import {
  FIELD_REGISTRY,
  NULL_OPERATORS,
  OPERATORS_BY_TYPE,
  RELATIVE_ANCHORS,
} from '@memora/filters';

const LANGS = ['pl', 'en'];
const I18N = new URL('../public/i18n/', import.meta.url);
const load = (lang, scope = '') =>
  JSON.parse(readFileSync(new URL(`${scope ? `${scope}/` : ''}${lang}.json`, I18N), 'utf8'));
const flatten = (obj, prefix = '') =>
  Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' ? flatten(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );

const required = [];
for (const fields of Object.values(FIELD_REGISTRY)) {
  for (const [field, def] of Object.entries(fields)) {
    required.push(def.label);
    for (const v of def.values ?? []) required.push(`filters.value.${field}.${v}`);
  }
}
for (const op of [...Object.values(OPERATORS_BY_TYPE).flat(), ...NULL_OPERATORS])
  required.push(`filters.op.${op}`);
for (const a of RELATIVE_ANCHORS) required.push(`filters.anchor.${a}`);

const dicts = Object.fromEntries(LANGS.map((l) => [l, new Set(flatten(load(l)))]));
const problems = [];
for (const lang of LANGS) {
  for (const key of required) if (!dicts[lang].has(key)) problems.push(`${lang}: missing ${key}`);
  for (const other of LANGS) {
    if (other === lang) continue;
    for (const key of dicts[lang])
      if (!dicts[other].has(key)) problems.push(`${other}: missing ${key} (present in ${lang})`);
  }
}
const scopes = readdirSync(I18N, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);
let scopedKeys = 0;
for (const scope of scopes) {
  const scoped = {};
  for (const lang of LANGS) {
    if (!existsSync(new URL(`${scope}/${lang}.json`, I18N))) {
      problems.push(`${scope}: missing ${lang}.json`);
      continue;
    }
    scoped[lang] = new Set(flatten(load(lang, scope)));
  }
  for (const lang of Object.keys(scoped))
    for (const other of Object.keys(scoped))
      if (other !== lang)
        for (const key of scoped[lang])
          if (!scoped[other].has(key))
            problems.push(`${scope}/${other}: missing ${key} (present in ${lang})`);
  scopedKeys += scoped.pl?.size ?? 0;
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(
  `i18n ok (${dicts.pl.size} keys` +
    (scopes.length ? `; scopes ${scopes.join(', ')}: ${scopedKeys} keys` : '') +
    ')',
);
