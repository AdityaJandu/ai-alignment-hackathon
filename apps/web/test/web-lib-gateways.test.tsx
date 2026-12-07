import * as apiClient from "@persona-os/api-client";
import * as sharedPkg from "@persona-os/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button } from "@/components/ui/button";
import { firePrefetch, liveQueryOptions } from "@/lib/live-query";
import * as sharedGateway from "@/lib/shared";
import * as trpcClientGateway from "@/lib/trpc-client";

describe("web external package gateways", () => {
  it("trpc-client forwards the client tRPC and TanStack Query bindings used by modules", () => {
    expect(trpcClientGateway.trpc).toBe(apiClient.trpc);
    expect(trpcClientGateway.trpcClient).toBe(apiClient.trpcClient);
    expect(trpcClientGateway.ApiProvider).toBe(apiClient.ApiProvider);
    expect(trpcClientGateway.getQueryClient).toBe(apiClient.getQueryClient);
    expect(trpcClientGateway.useQuery).toBeTypeOf("function");
    expect(trpcClientGateway.useMutation).toBeTypeOf("function");
    expect(trpcClientGateway.useSuspenseQuery).toBeTypeOf("function");
    expect(trpcClientGateway.useQueryClient).toBeTypeOf("function");
    expect(trpcClientGateway.HydrationBoundary).toBeTypeOf("function");
    expect(trpcClientGateway.dehydrate).toBeTypeOf("function");
    expect(trpcClientGateway.QueryErrorResetBoundary).toBeTypeOf("function");
  });

  it("shared forwards the domain helpers with identical behavior", () => {
    expect(sharedGateway.parseAppError({ data: { code: "UNAUTHORIZED" } })).toEqual(
      sharedPkg.parseAppError({ data: { code: "UNAUTHORIZED" } }),
    );
    expect(sharedGateway.SharedErrorBoundary).toBe(sharedPkg.ErrorBoundary);
  });

  it("components/ui renders Button component", () => {
    expect(renderToStaticMarkup(<Button>Deploy</Button>)).toContain("Deploy");
  });

  it("live-query exposes the 15s poll contract and swallows fired prefetch rejections", async () => {
    expect(liveQueryOptions).toEqual({ refetchInterval: 15_000, refetchOnWindowFocus: true });

    const seen: unknown[] = [];
    const listener = (reason: unknown) => seen.push(reason);
    process.on("unhandledRejection", listener);
    firePrefetch(Promise.reject(new Error("prefetch failed")));
    await new Promise((resolve) => setTimeout(resolve, 0));
    process.off("unhandledRejection", listener);

    expect(seen).toEqual([]);
  });
});
