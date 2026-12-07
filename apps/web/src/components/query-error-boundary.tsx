"use client";

import type { ReactNode } from "react";
import { Button, Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui";
import { type FallbackProps, SharedErrorBoundary } from "@/lib/shared";
import { QueryErrorResetBoundary } from "@/lib/trpc-client";

export type { FallbackProps };

/**
 * Default fallback view displayed when a query error occurs and no custom fallback is supplied.
 *
 * @param props - Error boundary fallback properties.
 * @returns Rendered error notice card with a retry button.
 * @throws Never.
 */
function DefaultQueryErrorFallback({ error, resetErrorBoundary }: FallbackProps) {
  return (
    <Card size="sm" className="border-destructive/30 bg-destructive/10">
      <CardHeader>
        <CardTitle className="text-sm font-semibold text-destructive">
          Something went wrong
        </CardTitle>
        <CardDescription className="text-xs text-muted-foreground">
          {error instanceof Error ? error.message : "An unexpected error occurred"}
        </CardDescription>
      </CardHeader>
      <CardFooter>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={resetErrorBoundary}
          className="text-xs"
        >
          Try again
        </Button>
      </CardFooter>
    </Card>
  );
}

export interface QueryErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode | ((props: FallbackProps) => ReactNode);
}

/**
 * Query-aware error boundary that connects React error boundaries to TanStack Query's
 * reset boundary so that triggering a retry re-executes failed useSuspenseQuery queries.
 *
 * @param props - Boundary child nodes and optional custom fallback.
 * @returns Wrapped component tree protected by the query reset boundary.
 * @throws Never.
 */
export function QueryErrorBoundary({ children, fallback }: QueryErrorBoundaryProps) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <SharedErrorBoundary
          onReset={reset}
          fallbackRender={
            typeof fallback === "function"
              ? fallback
              : fallback
                ? () => fallback
                : DefaultQueryErrorFallback
          }
        >
          {children}
        </SharedErrorBoundary>
      )}
    </QueryErrorResetBoundary>
  );
}
