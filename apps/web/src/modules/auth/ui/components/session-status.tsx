"use client";

/**
 * Diagnostic card showing current authenticated session state.
 *
 * Reads `auth.viewer` from TanStack Query cache, displaying authenticated status,
 * user email, user ID, and active organization ID.
 */

import {
  Badge,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import { trpc, useSuspenseQuery } from "@/lib/trpc-client";

/**
 * Session status indicator card.
 */
export function SessionStatus() {
  const { data } = useSuspenseQuery(trpc.auth.viewer.queryOptions());

  return (
    <Card className="backdrop-blur border-border/60 bg-card/60">
      <CardHeader>
        <CardTitle className="text-base">Session State</CardTitle>
        <CardAction>
          <Badge variant={data.user ? "default" : "secondary"}>
            {data.user ? "Authenticated" : "Guest"}
          </Badge>
        </CardAction>
        <CardDescription>
          {data.user ? `Logged in as ${data.user.email}` : "Unauthenticated Guest"}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">
          Prefetched on server and hydrated directly into TanStack Query cache.
        </p>
        {data.user && (
          <Card
            size="sm"
            className="bg-muted/60 p-3 font-mono text-xs text-muted-foreground overflow-x-auto ring-0"
          >
            {JSON.stringify(
              { user: data.user.id },
              null,
              2,
            )}
          </Card>
        )}
      </CardContent>
    </Card>
  );
}
