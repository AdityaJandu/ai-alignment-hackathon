import { Redirect, Stack } from "expo-router";
import { useSession } from "@/lib/auth-client";
import { resolveProtectedRouteGuard } from "@/lib/route-guards";

/**
 * Authenticated application stack layout (`(app)`).
 */
export default function AppLayout() {
  const session = useSession();
  const redirectTarget = resolveProtectedRouteGuard(session);

  if (redirectTarget) {
    return <Redirect href={redirectTarget} />;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}
