import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/** The viewer payload the two components under test read. */
interface ViewerFixture {
  user: { id: string; name?: string; email?: string } | null;
  session: { activeOrganizationId?: string | null } | null;
  activeOrg: { id: string; name: string; slug: string } | null;
  organizations: Array<{ id: string; name: string; slug: string }>;
}

const trpcMock = vi.hoisted((): { viewerData: ViewerFixture } => ({
  viewerData: {
    user: null,
    session: null,
    activeOrg: null,
    organizations: [],
  },
}));

vi.mock("@persona-os/api-client", async () => {
  const actual =
    await vi.importActual<typeof import("@tanstack/react-query")>("@tanstack/react-query");
  return {
    ...actual,
    useSuspenseQuery: () => ({ data: trpcMock.viewerData }),
    trpc: {
      auth: {
        viewer: {
          queryKey: () => ["auth", "viewer"],
          queryOptions: () => ({ queryKey: ["auth", "viewer"] }),
        },
        session: {
          queryKey: () => ["auth", "session"],
          queryOptions: () => ({ queryKey: ["auth", "session"] }),
        },
      },
    },
  };
});

vi.mock("@persona-os/auth/client", () => ({
  authClient: {
    signOut: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import { SessionStatus } from "../src/modules/auth/ui/components/session-status";
import { UserMenu } from "../src/modules/auth/ui/components/user-menu";

describe("Web Auth UI Components", () => {
  function renderWithClient(component: React.ReactElement) {
    const qc = new QueryClient();
    return renderToStaticMarkup(<QueryClientProvider client={qc}>{component}</QueryClientProvider>);
  }

  describe("UserMenu", () => {
    it("renders nothing when user is null", () => {
      trpcMock.viewerData = {
        user: null,
        session: null,
        activeOrg: null,
        organizations: [],
      };
      const html = renderWithClient(<UserMenu />);
      expect(html).toBe("");
    });

    it("renders user information when authenticated", () => {
      trpcMock.viewerData = {
        user: { id: "u-1", name: "CEO Alice", email: "alice@example.test" },
        session: { activeOrganizationId: "org-alpha" },
        activeOrg: { id: "org-alpha", name: "Alpha Corp", slug: "alpha" },
        organizations: [{ id: "org-alpha", name: "Alpha Corp", slug: "alpha" }],
      };
      const html = renderWithClient(<UserMenu />);
      expect(html).toContain("CEO Alice");
      expect(html).toContain("Sign Out");
    });

    it("renders user email when name is not provided", () => {
      trpcMock.viewerData = {
        user: { id: "u-2", email: "bob@example.test" },
        session: { activeOrganizationId: null },
        activeOrg: null,
        organizations: [],
      };
      const html = renderWithClient(<UserMenu />);
      expect(html).toContain("bob@example.test");
      expect(html).not.toContain("Alpha Corp");
    });
  });

  describe("SessionStatus", () => {
    it("renders Guest badge when unauthenticated", () => {
      trpcMock.viewerData = {
        user: null,
        session: null,
        activeOrg: null,
        organizations: [],
      };
      const html = renderWithClient(<SessionStatus />);
      expect(html).toContain("Guest");
      expect(html).toContain("Unauthenticated Guest");
    });

    it("renders Authenticated badge and user id when authenticated", () => {
      trpcMock.viewerData = {
        user: { id: "usr_executive", email: "exec@company.com" },
        session: { activeOrganizationId: "org_acme" },
        activeOrg: { id: "org_acme", name: "Acme Corp", slug: "acme" },
        organizations: [{ id: "org_acme", name: "Acme Corp", slug: "acme" }],
      };
      const html = renderWithClient(<SessionStatus />);
      expect(html).toContain("Authenticated");
      expect(html).toContain("exec@company.com");
      expect(html).toContain("usr_executive");
    });
  });
});
