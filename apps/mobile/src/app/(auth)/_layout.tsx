import { Redirect, Stack } from "expo-router";
import { useSession } from "@/lib/auth-client";
import { resolveAuthRouteGuard } from "@/lib/route-guards";

/**
 * Getting-started route group layout (`(auth)`).
 * Ejects authenticated users to the home screen.
 */
export default function AuthLayout() {
  const session = useSession();
  const redirectTarget = resolveAuthRouteGuard(session);

  if (redirectTarget) {
    return <Redirect href={redirectTarget} />;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}
