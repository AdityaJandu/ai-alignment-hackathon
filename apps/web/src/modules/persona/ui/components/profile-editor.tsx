import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui";
import { type RouterInputs, trpc, useMutation, useQueryClient } from "@/lib/trpc-client";
import { type PersonaSnapshot, preferenceChanges, preferencePatch } from "../../lib/preferences";
import { refreshPersona } from "../../lib/queries";
import { PreferenceChanges } from "./preference-changes";
import { LearningField, PreferenceFields } from "./preference-fields";
import { RequestError } from "./request-state";

export function ProfileEditor({
  base,
  activeVersion,
  onSaved,
  onCancel,
}: {
  base: PersonaSnapshot;
  activeVersion: number;
  onSaved: (version: number) => void;
  onCancel: () => void;
}) {
  const [preferences, setPreferences] = useState(base.preferences);
  const [learning, setLearning] = useState(base.learning);
  const [request, setRequest] = useState<RouterInputs["persona"]["update"] | null>(null);
  const queryClient = useQueryClient();
  const update = useMutation(
    trpc.persona.update.mutationOptions({
      onSuccess: async (updated) => {
        await refreshPersona(queryClient);
        onSaved(updated.version);
      },
      onError: (error) =>
        error.data?.code === "CONFLICT" ? refreshPersona(queryClient) : undefined,
    }),
  );
  const changes = preferenceChanges(base.preferences, preferences);
  const learningChanged = learning !== base.learning;
  const stale = activeVersion !== base.version || update.error?.data?.code === "CONFLICT";

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const patch = preferencePatch(changes);
    if (stale || (!patch && !learningChanged)) return;
    setRequest({
      commandId: crypto.randomUUID(),
      expectedVersion: base.version,
      ...(patch && { patch }),
      ...(learningChanged && { learning }),
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Editing Version {base.version}</p>
      {stale ? (
        <RequestError message="The active version changed. Cancel this edit and review the latest profile." />
      ) : null}
      {request ? (
        <div className="space-y-4">
          <h3 className="font-medium">Review changes</h3>
          <PreferenceChanges
            changes={
              learningChanged
                ? [
                    ...changes,
                    {
                      field: "learning",
                      from: base.learning ? "on" : "off",
                      to: learning ? "on" : "off",
                    },
                  ]
                : changes
            }
          />
          {update.isError && !stale ? (
            <RequestError message="Could not save the changes. Try saving again." />
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={stale || update.isPending}
              onClick={() => update.mutate(request)}
            >
              {update.isPending ? "Saving…" : "Save changes"}
            </Button>
            {!stale ? (
              <Button
                type="button"
                variant="outline"
                disabled={update.isPending}
                onClick={() => {
                  update.reset();
                  setRequest(null);
                }}
              >
                Back to editing
              </Button>
            ) : null}
            <Button type="button" variant="ghost" disabled={update.isPending} onClick={onCancel}>
              Cancel edit
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={review} className="space-y-4">
          <fieldset disabled={stale} className="space-y-4">
            <PreferenceFields values={preferences} onChange={setPreferences} />
            <LearningField learning={learning} onChange={setLearning} disabled={stale} />
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={stale || (changes.length === 0 && !learningChanged)}>
              Review changes
            </Button>
            <Button type="button" variant="ghost" onClick={onCancel}>
              Cancel edit
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
