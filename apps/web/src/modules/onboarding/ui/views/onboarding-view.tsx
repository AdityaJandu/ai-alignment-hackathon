import { type FormEvent, useState } from "react";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { trpc, useMutation, useQueryClient } from "@/lib/trpc-client";
import { emptyPreferences } from "@/modules/persona/lib/preferences";
import { refreshPersona } from "@/modules/persona/lib/queries";
import { LearningField, PreferenceFields } from "@/modules/persona/ui/components/preference-fields";
import { RequestError } from "@/modules/persona/ui/components/request-state";

export function OnboardingView({ onComplete }: { onComplete: () => void }) {
  const [preferences, setPreferences] = useState(emptyPreferences);
  const [learning, setLearning] = useState(false);
  const queryClient = useQueryClient();
  const complete = useMutation(
    trpc.onboarding.complete.mutationOptions({
      onSuccess: async () => {
        onComplete();
        await Promise.all([
          refreshPersona(queryClient),
          queryClient.invalidateQueries(trpc.onboarding.status.queryFilter()),
        ]);
      },
      onError: (error) =>
        error.data?.code === "CONFLICT"
          ? queryClient.invalidateQueries(trpc.onboarding.status.queryFilter())
          : undefined,
    }),
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (complete.isPending) return;
    const previous = complete.variables;
    const commandId =
      previous?.preferences === preferences && previous.learning === learning
        ? previous.commandId
        : crypto.randomUUID();
    complete.mutate({ commandId, preferences, learning });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-xl">Set up your persona</h2>
        </CardTitle>
        <CardDescription>
          Pick how you want connected assistants to work with you. You can skip any preference.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-5">
          <fieldset disabled={complete.isPending} className="space-y-5">
            <PreferenceFields values={preferences} onChange={setPreferences} emptyLabel="Skip" />
            <LearningField
              learning={learning}
              onChange={setLearning}
              disabled={complete.isPending}
            />
          </fieldset>
          {complete.isError ? (
            <RequestError message="Could not set up your profile. Try confirming again." />
          ) : null}
          <Button type="submit" disabled={complete.isPending}>
            {complete.isPending ? "Creating profile…" : "Confirm Version 1"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
