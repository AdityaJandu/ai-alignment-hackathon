import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth-server";
import { resolveProtectedRouteGuard } from "@/lib/route-guards";
import { PersonaHome } from "@/modules/persona/ui/views/persona-home";

export default async function HomePage() {
  const session = await getSession();

  const redirectTarget = resolveProtectedRouteGuard(session);
  if (redirectTarget) {
    redirect(redirectTarget);
  }

  return <PersonaHome key={session?.user.id} />;
}
