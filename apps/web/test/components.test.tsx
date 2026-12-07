import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const navMock = vi.hoisted(() => ({
  pathname: "/",
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navMock.pathname,
}));

import { ErrorState } from "../src/components/error-state";
import { QueryErrorBoundary } from "../src/components/query-error-boundary";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../src/components/ui/input-group";
import { Spinner } from "../src/components/ui/spinner";
import { liveQueryOptions } from "../src/lib/live-query";

describe("ErrorState component", () => {
  it("renders authentication required state for UNAUTHORIZED", () => {
    const html = renderToStaticMarkup(<ErrorState error={{ data: { code: "UNAUTHORIZED" } }} />);
    expect(html).toContain("Authentication Required");
    expect(html).toContain("UNAUTHORIZED");
    expect(html).not.toContain("Try Again");
  });

  it("renders retry button when isRetryable and onRetry callback provided", () => {
    const onRetry = vi.fn();
    const html = renderToStaticMarkup(
      <ErrorState error={{ data: { code: "TOO_MANY_REQUESTS" } }} onRetry={onRetry} />,
    );
    expect(html).toContain("Rate Limit Exceeded");
    expect(html).toContain("Try Again");
  });

  it("does not render retry button if error is not retryable even with onRetry callback", () => {
    const onRetry = vi.fn();
    const html = renderToStaticMarkup(
      <ErrorState error={{ data: { code: "FORBIDDEN" } }} onRetry={onRetry} />,
    );
    expect(html).toContain("Access Restricted");
    expect(html).not.toContain("Try Again");
  });

  it("renders custom title override when provided", () => {
    const html = renderToStaticMarkup(
      <ErrorState error={new Error("boom")} title="Custom Failure Notice" />,
    );
    expect(html).toContain("Custom Failure Notice");
  });
});

describe("QueryErrorBoundary component", () => {
  it("renders children when no error occurs", () => {
    const html = renderToStaticMarkup(
      <QueryErrorBoundary>
        <div>Normal content</div>
      </QueryErrorBoundary>,
    );
    expect(html).toContain("Normal content");
  });
});

describe("liveQueryOptions", () => {
  it("defines canonical 15-second polling window with focus refetching", () => {
    expect(liveQueryOptions.refetchInterval).toBe(15000);
    expect(liveQueryOptions.refetchOnWindowFocus).toBe(true);
  });
});

describe("InputGroup primitive", () => {
  it("renders input group with addons and data slots", () => {
    const html = renderToStaticMarkup(
      <InputGroup>
        <InputGroupAddon>
          <span>Icon</span>
        </InputGroupAddon>
        <InputGroupInput placeholder="Email" />
      </InputGroup>,
    );
    expect(html).toContain('data-slot="input-group"');
    expect(html).toContain('data-slot="input-group-addon"');
    expect(html).toContain('data-slot="input-group-control"');
    expect(html).toContain('placeholder="Email"');
  });
});

describe("Spinner primitive", () => {
  it("renders with default size-4, animation, and accessibility semantics", () => {
    const html = renderToStaticMarkup(<Spinner />);
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-label="Loading"');
    expect(html).toContain("size-4");
    expect(html).toContain("animate-spin");
  });

  it("supports sizing and color overrides through utility classes", () => {
    const html = renderToStaticMarkup(<Spinner className="size-3.5 text-muted-foreground" />);
    expect(html).toContain("size-3.5");
    expect(html).toContain("text-muted-foreground");
    expect(html).toContain('role="status"');
  });
});
