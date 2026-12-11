import { Injectable } from '@nestjs/common';
import type { Transaction } from 'kysely';
import type { DB } from '../db/schema.js';

// Polityka dla zawartości usuwanego folderu (D-42) bez łamania granic modułów: moduł organization
// nie zna tabel notatek ani zasobów. Moduły library i cards rejestrują tu swoje handlery, a
// organization wywołuje je w tej samej transakcji, w której usuwa poddrzewo folderów.

export interface FolderContentHandler {
  readonly name: string;
  /** Przenosi zawartość folderów do korzenia (folder_id = NULL). */
  moveToRoot(trx: Transaction<DB>, userId: string, folderIds: readonly string[]): Promise<void>;
  /** Usuwa miękko zawartość folderów z podanym znacznikiem czasu (ten sam co dla folderów). */
  softDelete(
    trx: Transaction<DB>,
    userId: string,
    folderIds: readonly string[],
    at: Date,
  ): Promise<void>;
}

@Injectable()
export class FolderContentRegistry {
  private readonly handlers: FolderContentHandler[] = [];

  register(handler: FolderContentHandler): void {
    this.handlers.push(handler);
  }

  all(): readonly FolderContentHandler[] {
    return this.handlers;
  }
}
