import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth-server";
import { resolveProtectedRouteGuard } from "@/lib/route-guards";

export const metadata = {
  title: "Fly On",
  description: "Peer-to-peer express corridor for electronics",
};

export default async function HomePage() {
  const session = await getSession();

  const redirectTarget = resolveProtectedRouteGuard(session);
  if (redirectTarget) {
    redirect(redirectTarget);
  }

  return (
    <main className="min-h-screen bg-background text-foreground flex items-center justify-center p-4">
      {/* Blank landing page after authentication */}
    </main>
  );
}

