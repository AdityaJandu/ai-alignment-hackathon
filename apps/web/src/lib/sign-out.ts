/**
 * Drop cached tenant data even when the server cannot revoke the session.
 */
export interface SignOutDeps {
  /** Revokes the session server-side (`authClient.signOut`). */
  revokeSession: () => Promise<unknown>;
  /** Cancels in-flight queries and clears cached tenant data. */
  purgeCaches: () => void;
}

export async function runSignOut(deps: SignOutDeps): Promise<void> {
  try {
    await deps.revokeSession();
  } finally {
    deps.purgeCaches();
  }
}
