import { sql, type RawBuilder } from 'kysely';

// Niezmiennik 8: folder (i tagi) żyją na notatce. "Folder karty" definiuje WYŁĄCZNIE ta funkcja.
// Późniejsza hybryda (cards.folder_override_id) zmieni tylko to miejsce:
//   COALESCE(c.folder_override_id, n.folder_id)

export interface CardFolderScope {
  /** Alias tabeli cards w zapytaniu. */
  readonly cardAlias: string;
  /** Alias tabeli notes (złączonej po user_id i note_id). */
  readonly noteAlias: string;
}

export function cardFolderId(scope: CardFolderScope): RawBuilder<string | null> {
  return sql<string | null>`${sql.ref(`${scope.noteAlias}.folder_id`)}`;
}
