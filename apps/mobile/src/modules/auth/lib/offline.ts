import { parseAppError } from "@/lib/shared";

/**
 * Decides whether a failed session fetch means "offline" rather than "something broke".
 *
 * A dropped connection is not a sign-out: the bearer token stays where it is and the shell offers
 * a retry. Only a definitive rejection can end the session, and the offline screen is only honest
 * while a token is still held, so a first-run user who cannot reach the API gets the normal error.
 */
export function isOfflineSessionFailure(error: unknown, hasSessionToken: boolean): boolean {
  return hasSessionToken && parseAppError(error).code === "NETWORK_ERROR";
}
