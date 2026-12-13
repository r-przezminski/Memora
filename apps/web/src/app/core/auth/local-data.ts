// Dane konta w pamięci przeglądarki (RODO, D-91): po usunięciu konta znikają też lokalnie.
// Klucze z identyfikatorem użytkownika (skrzynka odpowiedzi) oraz stan biblioteki (rozwinięte
// foldery – identyfikatory folderów). Preferencje urządzenia (język, motyw) zostają: nie są
// danymi konta.

const ACCOUNT_KEYS = ['memora.folders.expanded'];

/** Usuwa z magazynu wszystkie klucze danego konta; zwraca usunięte. */
export function forgetAccountData(storage: Storage | undefined, userId: string): string[] {
  if (!storage) return [];
  const removed: string[] = [];
  for (let i = storage.length - 1; i >= 0; i--) {
    const key = storage.key(i);
    if (key && (key.includes(userId) || ACCOUNT_KEYS.includes(key))) removed.push(key);
  }
  for (const key of removed) storage.removeItem(key);
  return removed;
}
