import { QueryClient, QueryClientProvider, useSuspenseQuery } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { describe, expect, it } from "vitest";
import { QueryErrorBoundary } from "@/components/query-error-boundary";

describe("web QueryErrorBoundary", () => {
  it("renders fallback when useSuspenseQuery throws, and resets on retry", async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    });

    let attempts = 0;

    function FlakyQueryComponent() {
      const { data } = useSuspenseQuery({
        queryKey: ["flaky-query"],
        queryFn: async () => {
          attempts++;
          if (attempts === 1) {
            throw new Error("Flaky network failure");
          }
          return "Query succeeded!";
        },
      });

      return <div>{data}</div>;
    }

    render(
      <QueryClientProvider client={queryClient}>
        <QueryErrorBoundary
          fallback={({ error, resetErrorBoundary }) => (
            <div>
              <p>Error: {error instanceof Error ? error.message : "Error"}</p>
              <button type="button" onClick={resetErrorBoundary}>
                Retry query
              </button>
            </div>
          )}
        >
          <Suspense fallback={<div>Loading...</div>}>
            <FlakyQueryComponent />
          </Suspense>
        </QueryErrorBoundary>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Error: Flaky network failure")).toBeDefined();

    fireEvent.click(screen.getByText("Retry query"));

    expect(await screen.findByText("Query succeeded!")).toBeDefined();
    expect(attempts).toBe(2);
  });
});
