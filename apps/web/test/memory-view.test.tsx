import { fireEvent, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { renderHome } from "./persona-fixtures";

const memoryId = "35868db4-b97c-44d1-a47c-29b19f728943";

it("shows pending memory and sends explicit browser approval for the displayed record", async () => {
  const approve = vi.fn();
  const memory = {
    id: memoryId,
    projectId: null,
    text: "Use synthetic fixtures for review.",
    kind: "semantic",
    source: "user",
    status: "pending",
    task: "review",
    confidence: "high",
    createdAt: "2026-01-01T00:00:00.000Z",
    approvedAt: null,
    expiresAt: null,
    reviewUntil: "2026-02-01T00:00:00.000Z",
  };
  await renderHome({
    "memory.list": () => ({ projects: [], records: [memory] }),
    "memory.approve": approve.mockReturnValue({ ...memory, status: "approved" }),
  });
  fireEvent.click(await screen.findByRole("tab", { name: "Memory" }));
  expect(await screen.findByText(memory.text)).toBeInTheDocument();
  const panel = within(screen.getByRole("tabpanel"));
  fireEvent.click(panel.getByRole("button", { name: "Approve memory" }));
  await vi.waitFor(() => expect(approve).toHaveBeenCalledWith({ id: memoryId, consent: true }));
});
