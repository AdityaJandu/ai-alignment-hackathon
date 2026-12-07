import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth-server";
import { resolveAuthRouteGuard } from "@/lib/route-guards";
import { SignUpView } from "@/modules/auth";

export const metadata = {
  title: "Create Account",
  description: "Create an account to get started",
};

export default async function SignUpPage() {
  const session = await getSession();
  const redirectTarget = resolveAuthRouteGuard(session);
  if (redirectTarget) {
    redirect(redirectTarget);
  }

  return (
    <div className="mx-auto w-full max-w-md space-y-4">
      <div className="text-center space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Get Started</h1>
        <p className="text-xs text-muted-foreground">
          Create a new account.
        </p>
      </div>
      <SignUpView />
    </div>
  );
}
