"use client";

/**
 * User identity badge and sign-out menu.
 * Displays user display name or email, and a sign-out button.
 */

import { LogOut, User } from "lucide-react";
import { useRouter } from "next/navigation";
import { Badge, Button } from "@/components/ui";
import { signOut } from "@/lib/auth-client";
import { ROUTES } from "@/lib/route-guards";
import { trpc, useSuspenseQuery } from "@/lib/trpc-client";

export function UserMenu() {
  const router = useRouter();
  const { data } = useSuspenseQuery(trpc.auth.viewer.queryOptions());

  const handleSignOut = async () => {
    await signOut();
    router.push(ROUTES.signIn);
  };

  if (!data?.user) {
    return null;
  }

  return (
    <div className="flex items-center gap-2">
      <Badge
        variant="outline"
        className="flex items-center gap-2 border-border/60 bg-muted/30 rounded-lg px-2.5 py-1 font-normal text-foreground"
      >
        <User className="size-3.5 text-muted-foreground" />
        <span className="text-xs font-medium text-foreground max-w-30 truncate">
          {data.user.name || data.user.email}
        </span>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={handleSignOut}
          title="Sign Out"
          className="text-muted-foreground hover:text-destructive transition-colors ml-1"
        >
          <LogOut className="size-3" />
        </Button>
      </Badge>
    </div>
  );
}
