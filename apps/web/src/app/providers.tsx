"use client";

/**
 * Root client-side provider wrapper.
 *
 * Mounts `@vantage/api-client`'s `ApiProvider` containing the QueryClientProvider
 * and tRPC client context for all client component subtrees.
 */

import type { ReactNode } from "react";
import { ApiProvider } from "@/lib/trpc-client";

export function Providers({ children }: { children: ReactNode }) {
  return <ApiProvider>{children}</ApiProvider>;
}
