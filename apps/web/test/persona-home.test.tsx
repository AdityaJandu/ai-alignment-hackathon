import type { PersonaSnapshot } from "@persona-os/shared";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { trpc } from "@/lib/trpc-client";
import { firstVersion, loadHome, renderHome, rpcError } from "./persona-fixtures";

describe("authenticated persona home", () => {
  it("redirects visitors with no valid session to sign-in", async () => {
    await expect(loadHome(false)).rejects.toThrow("Redirected to /sign-in");
  });

  it("creates Version 1 with skipped answers and learning off", async () => {
    let complete = false;
    const created = {
      ...firstVersion,
      preferences: { global: {}, coding: {} },
      learning: false,
    };
    const submit = vi.fn(() => {
      complete = true;
      return created;
    });
    await renderHome({
      "onboarding.status": () => ({ complete }),
      "onboarding.complete": submit,
      "persona.active": () => (complete ? created : null),
    });

    expect(await screen.findByRole("heading", { name: "Set up your persona" })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /allow learning proposals/i })).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Confirm Version 1" }));

    expect(await screen.findByRole("heading", { name: "Active profile" })).toBeVisible();
    expect(screen.getByText("No preferences set.")).toBeVisible();
    expect(submit).toHaveBeenCalledWith({
      commandId: expect.any(String),
      preferences: { global: {}, coding: {} },
      learning: false,
    });
  });

  it("shows a loading state and lets the user retry a failed onboarding status query", async () => {
    let allowStatus = false;
    await renderHome({
      "onboarding.status": () =>
        allowStatus
          ? { complete: false }
          : rpcError("Status unavailable", "INTERNAL_SERVER_ERROR", 500),
    });

    expect(screen.getByRole("status", { name: "Loading persona" })).toBeVisible();
    const error = await screen.findByRole("alert");
    expect(error).toHaveTextContent(/could not load/i);
    allowStatus = true;
    fireEvent.click(within(error).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Set up your persona" })).toBeVisible();
  });

  it("shows an edit conflict and refreshes the profile before a new edit", async () => {
    let active: number = firstVersion.version;
    const update = vi.fn(() => {
      active = 2;
      return rpcError("The active version changed. Review the latest profile and try again.");
    });
    await renderHome({
      "persona.active": () => ({ ...firstVersion, version: active }),
      "persona.update": update,
    });

    fireEvent.click(await screen.findByRole("button", { name: "Edit preferences" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Tone" }), {
      target: { value: "direct" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Review changes" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/version changed/i);
    const profile = screen.getByRole("region", { name: "Active profile" });
    expect(await within(profile).findByText("Version 2")).toBeVisible();
    expect(update).toHaveBeenCalledWith({
      commandId: expect.any(String),
      expectedVersion: 1,
      patch: { global: { tone: "direct" } },
    });
  });

  it("previews a historical change and reuses the restore command when the request is retried", async () => {
    let active: PersonaSnapshot = {
      ...firstVersion,
      version: 2,
      source: "edit",
      preferences: { global: { tone: "direct" }, coding: {} },
    };
    let restoreAttempts = 0;
    const restore = vi.fn((_input: unknown) => {
      if (restoreAttempts++ === 0) {
        return rpcError("Restore unavailable", "INTERNAL_SERVER_ERROR", 500);
      }
      active = { ...firstVersion, version: 3, source: "restore" };
      return active;
    });
    await renderHome({
      "persona.active": () => active,
      "persona.diff": () => [{ field: "global.tone", from: "direct", to: "warm" }],
      "persona.restore": restore,
    });

    fireEvent.click(await screen.findByRole("button", { name: "Compare version 1" }));
    const preview = await screen.findByRole("alertdialog", { name: "Restore Version 1" });
    expect(await within(preview).findByText(/direct.*warm/i)).toBeVisible();
    expect(restore).not.toHaveBeenCalled();

    fireEvent.click(within(preview).getByRole("button", { name: "Confirm restore" }));
    expect(await within(preview).findByRole("alert")).toBeVisible();
    fireEvent.click(within(preview).getByRole("button", { name: "Confirm restore" }));

    const profile = await screen.findByRole("region", { name: "Active profile" });
    expect(await within(profile).findByText("Version 3")).toBeVisible();
    const first = restore.mock.calls[0]?.[0];
    expect(first).toEqual({ commandId: expect.any(String), expectedVersion: 2, version: 1 });
    expect(restore).toHaveBeenNthCalledWith(2, first);
  });

  it("requires typed confirmation before erasing the profile and returns to first-run setup", async () => {
    let erased = false;
    const erase = vi.fn(() => {
      erased = true;
      return { erased: true };
    });
    const queryClient = await renderHome({
      "onboarding.status": () => ({ complete: !erased }),
      "persona.active": () => (erased ? null : firstVersion),
      "persona.erase": erase,
    });

    expect(await screen.findByText("Active", { exact: true })).toBeVisible();
    fireEvent.click(await screen.findByRole("button", { name: "Erase profile" }));
    const confirmation = await screen.findByRole("alertdialog", { name: "Erase your profile?" });
    const button = within(confirmation).getByRole("button", { name: "Permanently erase profile" });
    expect(button).toBeDisabled();
    fireEvent.change(within(confirmation).getByRole("textbox", { name: /type erase/i }), {
      target: { value: "erase" },
    });
    fireEvent.click(button);

    expect(await screen.findByRole("heading", { name: "Set up your persona" })).toBeVisible();
    expect(screen.getByText(/profile erased/i)).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Active profile" })).not.toBeInTheDocument();
    expect(erase).toHaveBeenCalledWith({ confirmation: "erase" });
    expect(queryClient.getQueryData(trpc.persona.active.queryKey())).toBeNull();
    expect(queryClient.getQueryData(trpc.persona.history.queryKey())).toBeUndefined();
    expect(await screen.findByRole("button", { name: "Sign Out" })).toBeVisible();
  });
});
