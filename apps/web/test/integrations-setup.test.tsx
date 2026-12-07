import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { trpcClient } from "@/lib/trpc-client";
import { renderHome, rpcError } from "./persona-fixtures";

const credential = "fixture-bearer-secret";
const endpoint = "https://persona.example.test/mcp";
const connection = {
  id: "fixture-connection",
  label: "Zed",
  scopes: ["persona:read"],
  issuedAt: "2026-12-01T00:00:00.000Z",
  expiresAt: "2027-12-01T00:00:00.000Z",
  revokedAt: null,
} as const;

describe("connection setup", () => {
  it("discloses an issued token once and keeps it out of setup and query or mutation caches", async () => {
    let connections: (typeof connection)[] = [];
    const issue = vi.fn(() => {
      connections = [connection];
      return { connection, token: credential };
    });
    const queryClient = await renderHome({
      "integrations.setup": () => ({ enabled: true, url: endpoint }),
      "integrations.list": () => connections,
      "integrations.issue": issue,
    });
    const mutationStates: unknown[] = [];
    const unsubscribe = queryClient.getMutationCache().subscribe(({ mutation }) => {
      if (mutation) mutationStates.push(mutation.state);
    });

    fireEvent.click(await screen.findByRole("tab", { name: "Connections" }));
    expect(await screen.findByText("No connections yet.")).toBeVisible();
    fireEvent.change(screen.getByRole("textbox", { name: "Connection label" }), {
      target: { value: "Zed" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Issue connection" }));

    expect(await screen.findByDisplayValue(credential)).toBeVisible();
    const config = screen.getByLabelText("Zed settings example");
    expect(config).toHaveTextContent(endpoint);
    expect(config).toHaveTextContent("Bearer <YOUR_CONNECTION_TOKEN>");
    expect(config).not.toHaveTextContent(credential);
    expect(issue).toHaveBeenCalledWith({ label: "Zed", scopes: ["persona:read"] });
    expect(JSON.stringify(queryClient.getQueriesData({}))).not.toContain(credential);
    await waitFor(() => expect(queryClient.getMutationCache().getAll()).toHaveLength(0));
    unsubscribe();
    expect(JSON.stringify(mutationStates)).not.toContain(credential);

    fireEvent.click(screen.getByRole("button", { name: "Dismiss token" }));
    expect(screen.queryByDisplayValue(credential)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Profile" }));
    fireEvent.click(screen.getByRole("tab", { name: "Connections" }));
    expect(await screen.findByText("Zed", { exact: true })).toBeVisible();
    expect(screen.queryByDisplayValue(credential)).not.toBeInTheDocument();
  });

  it("hides issuance when MCP setup is disabled", async () => {
    await renderHome({
      "integrations.setup": () => ({ enabled: false, url: null }),
      "integrations.list": () => [],
    });

    fireEvent.click(await screen.findByRole("tab", { name: "Connections" }));
    expect(await screen.findByText(/connection setup is disabled/i)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Issue connection" })).not.toBeInTheDocument();
  });

  it("discloses the replacement token when rotating and clears it when revoking", async () => {
    let current: Omit<typeof connection, "revokedAt"> & { revokedAt: string | null } = connection;
    const replacement = "fixture-replacement-token";
    const rotate = vi.fn(() => ({ connection: current, token: replacement }));
    const revoke = vi.fn(() => {
      current = { ...current, revokedAt: "2026-12-02T00:00:00.000Z" };
      return current;
    });
    await renderHome({
      "integrations.setup": () => ({ enabled: true, url: endpoint }),
      "integrations.list": () => [current],
      "integrations.rotate": rotate,
      "integrations.revoke": revoke,
    });

    fireEvent.click(await screen.findByRole("tab", { name: "Connections" }));
    fireEvent.click(await screen.findByRole("button", { name: "Rotate token" }));
    const panel = await screen.findByRole("region", { name: "One-time connection token" });
    expect(within(panel).getByDisplayValue(replacement)).toBeVisible();
    expect(rotate).toHaveBeenCalledWith({ id: connection.id });
    const revokeButton = screen.getByRole("button", { name: "Revoke" });
    await waitFor(() => expect(revokeButton).toBeEnabled());
    fireEvent.click(revokeButton);

    expect(await screen.findByText("Revoked")).toBeVisible();
    expect(screen.queryByDisplayValue(replacement)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Rotate token" })).not.toBeInTheDocument();
    expect(revoke).toHaveBeenCalledWith({ id: connection.id });
  });

  it("refreshes connections when an issue request fails after the server creates the connection", async () => {
    let issued = false;
    await renderHome({
      "integrations.setup": () => ({ enabled: true, url: endpoint }),
      "integrations.list": () => (issued ? [connection] : []),
      "integrations.issue": () => {
        issued = true;
        return rpcError("Response unavailable", "INTERNAL_SERVER_ERROR", 500);
      },
    });

    fireEvent.click(await screen.findByRole("tab", { name: "Connections" }));
    expect(await screen.findByText("No connections yet.")).toBeVisible();
    fireEvent.change(screen.getByRole("textbox", { name: "Connection label" }), {
      target: { value: "Zed" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Issue connection" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/could not confirm/i);
    expect(await screen.findByRole("button", { name: "Rotate token" })).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Connection token" })).not.toBeInTheDocument();
  });

  it("keeps an issued token out of concurrent tRPC mutation errors", async () => {
    await renderHome({
      "integrations.setup": () => ({ enabled: true, url: endpoint }),
      "integrations.list": () => [],
      "integrations.issue": () => ({ connection, token: credential }),
      "feedback.reject": () => rpcError("Proposal already decided"),
    });

    fireEvent.click(await screen.findByRole("tab", { name: "Connections" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "Connection label" }), {
      target: { value: "Zed" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Issue connection" }));
    const concurrentError = trpcClient.feedback.reject
      .mutate({ proposalId: "fixture-proposal" })
      .catch((error: unknown) => error);

    expect(await screen.findByDisplayValue(credential)).toBeVisible();
    expect(await concurrentError).toBeInstanceOf(Error);
    expect(JSON.stringify(await concurrentError)).not.toContain(credential);
  });
});
