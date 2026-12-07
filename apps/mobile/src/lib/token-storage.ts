/**
 * Hardware-backed secure storage for the mobile session bearer token.
 *
 * Persists the session token in Expo SecureStore (iOS Keychain and Android Keystore)
 * configured with device-only hardware encryption. Maintains an in-memory cache to avoid
 * repeated asynchronous native bridge calls on every HTTP request.
 */

const TOKEN_KEY = "vantage_session_token";

// Abstract storage backend interface matching Expo SecureStore API.
export interface StorageBackend {
  WHEN_UNLOCKED_THIS_DEVICE_ONLY?: number;
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(
    key: string,
    value: string,
    options?: { keychainAccessible?: number },
  ): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

let customBackend: StorageBackend | null = null;
let inMemoryToken: string | null = null;
let isLoaded = false;

/**
 * Overrides the underlying storage backend (used primarily in automated tests).
 *
 * @param backend Custom storage implementation, or null to revert to expo-secure-store.
 */
export function setStorageBackend(backend: StorageBackend | null): void {
  customBackend = backend;
  resetTokenStorageState();
}

/**
 * Resets in-memory cached state.
 */
export function resetTokenStorageState(): void {
  inMemoryToken = null;
  isLoaded = false;
}

async function getBackend(): Promise<StorageBackend> {
  if (customBackend) return customBackend;
  return import("expo-secure-store");
}

/**
 * Retrieves the stored session authentication token.
 * Reads from memory cache if already resolved; otherwise loads from SecureStore.
 *
 * @returns The session token string, or null if unauthenticated.
 */
export async function getSessionToken(): Promise<string | null> {
  if (isLoaded) return inMemoryToken;
  try {
    const store = await getBackend();
    inMemoryToken = await store.getItemAsync(TOKEN_KEY);
  } catch {
    inMemoryToken = null;
  }
  isLoaded = true;
  return inMemoryToken;
}

/**
 * Updates the stored session token.
 *
 * When passed a token string, persists it into SecureStore with device-only hardware encryption.
 * When passed null (logout), deletes the token, retrying once: a silently swallowed delete
 * failure would leave the bearer on disk while the UI reports signed-out.
 *
 * @param token New session token, or null to purge.
 */
export async function setSessionToken(token: string | null): Promise<void> {
  inMemoryToken = token;
  isLoaded = true;

  if (token) {
    try {
      const store = await getBackend();
      await store.setItemAsync(TOKEN_KEY, token, {
        keychainAccessible: store.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
    } catch {
      // Ignore storage errors in dev preview/unsupported environments
    }
    return;
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const store = await getBackend();
      await store.deleteItemAsync(TOKEN_KEY);
      return;
    } catch (err) {
      if (attempt === 1) {
        console.warn(
          "setSessionToken: secure-store delete failed twice; token may remain on disk",
          err,
        );
        // shortcut: after two failed deletes the bearer can persist on disk while memory reports
        // signed out; it only clears on a later sign-out. Upgrade when keychain deletes must be
        // guaranteed (e.g. requeue the delete on app foreground).
        throw err instanceof Error ? err : new Error("Failed to delete session token");
      }
    }
  }
}
