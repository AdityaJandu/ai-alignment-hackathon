/**
 * Sign-out ordering, shared by apps/web and apps/mobile.
 *
 * Server revocation runs first, but the token purge and the cache wipe both sit in `finally`:
 * an offline or rejected revocation still signs the device out, and a failed token delete
 * still drops the previous tenant's data from memory.
 */
export interface SignOutDeps {
  /** Revokes the session server-side (`authClient.signOut`). */
  revokeSession: () => Promise<unknown>;
  /** Purges the bearer token; apps/mobile passes this, the cookie-backed web session has none. */
  clearToken?: () => Promise<void>;
  /** Cancels in-flight queries and clears cached tenant data. */
  purgeCaches: () => void;
}

export async function runSignOut(deps: SignOutDeps): Promise<void> {
  try {
    await deps.revokeSession();
  } finally {
    try {
      if (deps.clearToken) {
        await deps.clearToken();
      }
    } finally {
      deps.purgeCaches();
    }
  }
}
