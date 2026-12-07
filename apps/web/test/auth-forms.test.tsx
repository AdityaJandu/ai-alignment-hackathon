import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@persona-os/api-client", async () => {
  const actual =
    await vi.importActual<typeof import("@tanstack/react-query")>("@tanstack/react-query");
  return {
    ...actual,
    useQueryClient: () => ({
      invalidateQueries: vi.fn(),
      query: vi.fn(),
    }),
    trpc: {
      auth: {
        viewer: {
          queryOptions: () => ({ queryKey: ["auth", "viewer"] }),
        },
        session: {
          queryOptions: () => ({ queryKey: ["auth", "session"] }),
        },
      },
    },
  };
});

vi.mock("@persona-os/auth/client", () => ({
  authClient: {
    signIn: {
      email: vi.fn(),
    },
    signUp: {
      email: vi.fn(),
    },
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import { SignInForm } from "../src/modules/auth/ui/components/sign-in-form";
import { SignUpForm } from "../src/modules/auth/ui/components/sign-up-form";

describe("Auth Forms", () => {
  function renderWithClient(component: React.ReactElement) {
    const qc = new QueryClient();
    return renderToStaticMarkup(<QueryClientProvider client={qc}>{component}</QueryClientProvider>);
  }

  describe("SignInForm", () => {
    it("renders email, password inputs, submit button, and sign up link", () => {
      const html = renderWithClient(<SignInForm />);

      expect(html).toContain("Sign In");
      expect(html).toContain('data-slot="field-group"');
      expect(html).toContain('data-slot="field"');
      expect(html).toContain('data-slot="field-label"');
      expect(html).toContain("Email Address");
      expect(html).toContain("Password");
      expect(html).toContain("Sign In");
      expect(html).toContain("Sign up");
      expect(html).toContain('href="/sign-up"');
    });
  });

  describe("SignUpForm", () => {
    it("renders name, email, password inputs, submit button, and sign in link", () => {
      const html = renderWithClient(<SignUpForm />);

      expect(html).toContain("Create Account");
      expect(html).toContain('data-slot="field-group"');
      expect(html).toContain('data-slot="field"');
      expect(html).toContain('data-slot="field-label"');
      expect(html).toContain('data-slot="field-description"');
      expect(html).toContain("Full Name");
      expect(html).toContain("Work Email");
      expect(html).toContain("Password");
      expect(html).toContain("Create Account");
      expect(html).toContain("Sign in");
      expect(html).toContain('href="/sign-in"');
    });
  });
});
