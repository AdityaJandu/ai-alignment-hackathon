import { type FormEvent, useId, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  FieldGroup,
  FieldLabel,
  Separator,
} from "@/components/ui";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  type RouterInputs,
  type RouterOutputs,
  trpc,
  useMutation,
  useQuery,
  useQueryClient,
} from "@/lib/trpc-client";
import {
  type PersonaSnapshot,
  preferenceChanges,
  preferencePatch,
} from "@/modules/persona/lib/preferences";
import { refreshPersona } from "@/modules/persona/lib/queries";
import { PreferenceChanges } from "@/modules/persona/ui/components/preference-changes";
import { PreferenceFields } from "@/modules/persona/ui/components/preference-fields";
import { LoadingCard, RequestError } from "@/modules/persona/ui/components/request-state";
import { Timestamp } from "@/modules/persona/ui/components/timestamp";

type FeedbackIntent = RouterInputs["feedback"]["submit"]["intent"];
type FeedbackReceipt = RouterOutputs["feedback"]["submit"];

const feedbackTypes = [
  { value: "preference", label: "Persistent preference" },
  { value: "factual", label: "Factual correction" },
  { value: "temporary", label: "Temporary instruction" },
  { value: "unclear", label: "Unsure" },
] as const satisfies ReadonlyArray<{ value: FeedbackIntent; label: string }>;

const proposalStatus = {
  needs_review: "Needs review",
  approved: "Approved",
  rejected: "Rejected",
  expired: "Expired",
  stale: "Stale",
};

function receiptMessage(receipt: FeedbackReceipt) {
  if (receipt.status === "recorded") return "Feedback acknowledged.";
  if (receipt.status === "needs_review") return "Proposal submitted for review.";
  if (receipt.status === "denied") {
    return {
      consent_required:
        "Enable learning proposals in your profile to submit a preference proposal.",
      needs_clarification: "Clarify which preference should change, then submit it for review.",
      unsafe_content: "This feedback could not be accepted. Choose a supported preference.",
    }[receipt.reason];
  }
  return proposalStatus[receipt.status];
}

function FeedbackForm({ profile }: { profile: PersonaSnapshot }) {
  const [intent, setIntent] = useState<FeedbackIntent>("preference");
  const [proposed, setProposed] = useState(profile.preferences);
  const id = useId();
  const queryClient = useQueryClient();
  const submit = useMutation(
    trpc.feedback.submit.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(trpc.feedback.pending.queryFilter()),
    }),
  );
  const patch =
    intent === "preference"
      ? preferencePatch(preferenceChanges(profile.preferences, proposed))
      : undefined;

  function submitFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submit.isPending || (intent === "preference" && !patch)) return;
    const previous = submit.variables;
    const submissionId =
      submit.isError &&
      previous?.intent === intent &&
      JSON.stringify(previous.patch) === JSON.stringify(patch)
        ? previous.submissionId
        : crypto.randomUUID();
    submit.mutate({ submissionId, intent, ...(patch && { patch }) });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-lg">Submit feedback</h2>
        </CardTitle>
        <CardDescription>
          Choose an explicit preference change to send it to your review queue.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={submitFeedback}>
          <fieldset disabled={submit.isPending} className="space-y-4">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor={id}>Feedback type</FieldLabel>
                <NativeSelect
                  id={id}
                  value={intent}
                  onChange={(event) => {
                    const next = feedbackTypes.find(
                      ({ value }) => value === event.currentTarget.value,
                    );
                    if (next) setIntent(next.value);
                  }}
                >
                  {feedbackTypes.map(({ value, label }) => (
                    <NativeSelectOption value={value} key={value}>
                      {label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
            </FieldGroup>
            {intent === "preference" ? (
              <PreferenceFields values={proposed} onChange={setProposed} />
            ) : null}
          </fieldset>
          {submit.isError ? <RequestError message="Could not submit feedback. Try again." /> : null}
          {submit.isSuccess ? (
            <p role="status" className="text-sm">
              {receiptMessage(submit.data)}
            </p>
          ) : null}
          <Button type="submit" disabled={submit.isPending || (intent === "preference" && !patch)}>
            {submit.isPending ? "Submitting…" : "Submit feedback"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function FeedbackView({ profile }: { profile: PersonaSnapshot }) {
  const title = useId();
  const queryClient = useQueryClient();
  const proposals = useQuery(trpc.feedback.pending.queryOptions());
  const approve = useMutation(
    trpc.feedback.approve.mutationOptions({
      onSuccess: () => refreshPersona(queryClient),
      onError: (error) =>
        error.data?.code === "CONFLICT" ? refreshPersona(queryClient) : undefined,
    }),
  );
  const reject = useMutation(
    trpc.feedback.reject.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(trpc.feedback.pending.queryFilter()),
      onError: (error) =>
        error.data?.code === "CONFLICT"
          ? queryClient.invalidateQueries(trpc.feedback.pending.queryFilter())
          : undefined,
    }),
  );
  const reviewing = approve.isPending || reject.isPending;

  return (
    <div className="space-y-4">
      <Card role="region" aria-labelledby={title}>
        <CardHeader>
          <CardTitle>
            <h2 id={title} className="text-lg">
              Feedback review
            </h2>
          </CardTitle>
          <CardDescription>
            Review proposed changes from the dashboard and connected clients.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {proposals.isPending ? (
            <LoadingCard label="Loading feedback proposals" />
          ) : proposals.isError ? (
            <RequestError
              message="Could not load feedback proposals."
              retry={() => void proposals.refetch()}
            />
          ) : proposals.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">No feedback proposals yet.</p>
          ) : (
            <ul className="space-y-4">
              {proposals.data.map((proposal, index) => {
                const status =
                  proposal.status === "needs_review" && proposal.baseVersion !== profile.version
                    ? "stale"
                    : proposal.status;
                const approvalError =
                  approve.error && approve.variables?.proposalId === proposal.id;
                const rejectionError = reject.error && reject.variables?.proposalId === proposal.id;
                return (
                  <li key={proposal.id} className="space-y-3">
                    {index > 0 ? <Separator /> : null}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm text-muted-foreground">
                        {proposal.channel === "connection" ? "Connected client" : "Dashboard"} ·
                        Version {proposal.baseVersion} · <Timestamp value={proposal.createdAt} />
                      </p>
                      <Badge variant={status === "needs_review" ? "default" : "secondary"}>
                        {status === "approved" && proposal.appliedVersion !== null
                          ? `Approved in Version ${proposal.appliedVersion}`
                          : proposalStatus[status]}
                      </Badge>
                    </div>
                    <PreferenceChanges changes={proposal.changes} />
                    {status === "stale" ? (
                      <p className="text-sm text-muted-foreground">
                        Submit this change again against the current profile.
                      </p>
                    ) : null}
                    {approvalError ? (
                      <RequestError
                        message={
                          approve.error?.data?.code === "CONFLICT"
                            ? "This proposal needs a new review against the current profile."
                            : "Could not approve this proposal."
                        }
                      />
                    ) : null}
                    {rejectionError ? (
                      <RequestError message="Could not reject this proposal." />
                    ) : null}
                    {status === "needs_review" || status === "stale" ? (
                      <div className="flex flex-wrap items-center gap-2">
                        {status === "needs_review" && profile.learning ? (
                          <Button
                            type="button"
                            size="sm"
                            disabled={reviewing}
                            onClick={() => {
                              reject.reset();
                              approve.mutate({
                                proposalId: proposal.id,
                                expectedVersion: proposal.baseVersion,
                              });
                            }}
                          >
                            Approve
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={reviewing}
                          onClick={() => {
                            approve.reset();
                            reject.mutate({ proposalId: proposal.id });
                          }}
                        >
                          Reject
                        </Button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
      <FeedbackForm key={profile.version} profile={profile} />
    </div>
  );
}
