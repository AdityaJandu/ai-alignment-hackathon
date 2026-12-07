import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { firstVersion, renderHome } from "./persona-fixtures";

const proposal = {
  id: "fixture-proposal",
  channel: "connection",
  changes: [{ field: "global.tone", from: "warm", to: "direct" }],
  baseVersion: 1,
  createdAt: firstVersion.createdAt,
  appliedVersion: null,
  status: "needs_review",
} as const;

describe("feedback review", () => {
  it("approves the displayed changes against their base version and refreshes the active profile", async () => {
    const approved = {
      ...firstVersion,
      version: 2,
      source: "feedback",
      preferences: { global: { tone: "direct" }, coding: {} },
    };
    let applied = false;
    const approve = vi.fn(() => {
      applied = true;
      return approved;
    });
    await renderHome({
      "persona.active": () => (applied ? approved : firstVersion),
      "feedback.pending": () => [
        applied ? { ...proposal, status: "approved", appliedVersion: 2 } : proposal,
      ],
      "feedback.approve": approve,
    });

    fireEvent.click(await screen.findByRole("tab", { name: "Feedback" }));
    const review = await screen.findByRole("region", { name: "Feedback review" });
    expect(await within(review).findByText(/warm.*direct/i)).toBeVisible();
    expect(within(review).getByText(/^connected client/i)).toBeVisible();
    fireEvent.click(within(review).getByRole("button", { name: "Approve" }));

    expect(await within(review).findByText(/approved in version 2/i)).toBeVisible();
    expect(approve).toHaveBeenCalledWith({ proposalId: "fixture-proposal", expectedVersion: 1 });
    fireEvent.click(screen.getByRole("tab", { name: "Profile" }));
    const profile = await screen.findByRole("region", { name: "Active profile" });
    expect(await within(profile).findByText("Version 2")).toBeVisible();
    expect(screen.getByText("Direct")).toBeVisible();
  });

  it("allows a stale proposal to be rejected while withholding approval", async () => {
    let rejected = false;
    const reject = vi.fn(() => {
      rejected = true;
      return { status: "rejected", id: proposal.id, baseVersion: proposal.baseVersion };
    });
    await renderHome({
      "persona.active": () => ({ ...firstVersion, version: 2 }),
      "feedback.pending": () => [{ ...proposal, status: rejected ? "rejected" : "stale" }],
      "feedback.reject": reject,
    });

    fireEvent.click(await screen.findByRole("tab", { name: "Feedback" }));
    const review = await screen.findByRole("region", { name: "Feedback review" });
    expect(await within(review).findByText(/stale/i)).toBeVisible();
    expect(within(review).queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    fireEvent.click(within(review).getByRole("button", { name: "Reject" }));

    expect(await within(review).findByText("Rejected")).toBeVisible();
    expect(reject).toHaveBeenCalledWith({ proposalId: "fixture-proposal" });
  });

  it("surfaces an unclear feedback receipt instead of adding a proposal", async () => {
    await renderHome({
      "feedback.pending": () => [],
      "feedback.submit": () => ({ status: "denied", reason: "needs_clarification" }),
    });

    fireEvent.click(await screen.findByRole("tab", { name: "Feedback" }));
    expect(await screen.findByText("No feedback proposals yet.")).toBeVisible();
    fireEvent.change(screen.getByRole("combobox", { name: "Feedback type" }), {
      target: { value: "unclear" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit feedback" }));

    expect(await screen.findByText(/clarify which preference should change/i)).toBeVisible();
    expect(screen.getByText("No feedback proposals yet.")).toBeVisible();
  });

  it("can propose clearing an active preference", async () => {
    const submit = vi.fn(() => ({ status: "needs_review", id: proposal.id, baseVersion: 1 }));
    await renderHome({ "feedback.pending": () => [], "feedback.submit": submit });

    fireEvent.click(await screen.findByRole("tab", { name: "Feedback" }));
    const tone = screen.getByRole("combobox", { name: "Tone" });
    expect(tone).toHaveValue("warm");
    fireEvent.change(tone, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit feedback" }));

    expect(await screen.findByText("Proposal submitted for review.")).toBeVisible();
    expect(submit).toHaveBeenCalledWith({
      submissionId: expect.any(String),
      intent: "preference",
      patch: { global: { tone: null } },
    });
  });
});
