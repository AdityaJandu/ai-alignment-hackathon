import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth-server";
import { resolveAuthRouteGuard } from "@/lib/route-guards";
import { SignInView } from "@/modules/auth";

export const metadata = {
  title: "Sign In",
  description: "Sign in to your account",
};

export default async function SignInPage() {
  const session = await getSession();
  const redirectTarget = resolveAuthRouteGuard(session);
  if (redirectTarget) {
    redirect(redirectTarget);
  }

  return (
    <div className="mx-auto w-full max-w-md space-y-4">
      <div className="text-center space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Welcome Back</h1>
        <p className="text-xs text-muted-foreground">
          Sign in to your account.
        </p>
      </div>
      <SignInView />
    </div>
  );
}
