// Komunikaty parseFilter (angielskie, techniczne) → klucze tłumaczeń dla użytkownika.
// Nieznany komunikat wraca bez zmian.

const PATTERNS: readonly (readonly [RegExp, string])[] = [
  [/must be a non-empty array/, 'filters.issue.pickValue'],
  [/must be a non-empty string/, 'filters.issue.enterText'],
  [/must be a finite number|finite numbers/, 'filters.issue.number'],
  [/from must not be (after|greater)/, 'filters.issue.range'],
  [/ISO 8601|kind must be|date must be/, 'filters.issue.date'],
  [/at most \d+ characters/, 'filters.issue.tooLong'],
  [/group must have a non-empty items/, 'filters.issue.emptyGroup'],
  [/nested deeper|more than \d+ nodes|relations can be nested/, 'filters.issue.tooComplex'],
  [/unknown field|operator for/, 'filters.issue.invalid'],
];

export function issueKey(message: string): string | null {
  return PATTERNS.find(([re]) => re.test(message))?.[1] ?? null;
}
