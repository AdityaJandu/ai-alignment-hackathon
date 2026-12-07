import { type RefObject, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import { trpc, useMutation, useQuery, useQueryClient } from "@/lib/trpc-client";
import { refreshPersona } from "../../lib/queries";
import { PreferenceChanges } from "./preference-changes";
import { LoadingCard, RequestError } from "./request-state";
import { Timestamp } from "./timestamp";

const sources = {
  onboarding: "Setup",
  edit: "Preference edit",
  feedback: "Approved feedback",
  restore: "Restored preferences",
};

function RestorePreview({
  version,
  expectedVersion,
  activeVersion,
  finalFocus,
  onClose,
}: {
  version: number;
  expectedVersion: number;
  activeVersion: number;
  finalFocus: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const diff = useQuery(trpc.persona.diff.queryOptions({ version }, { refetchOnMount: "always" }));
  const queryClient = useQueryClient();
  const restore = useMutation(
    trpc.persona.restore.mutationOptions({
      onSuccess: async () => {
        onClose();
        await refreshPersona(queryClient);
      },
      onError: (error) =>
        error.data?.code === "CONFLICT" ? refreshPersona(queryClient) : undefined,
    }),
  );
  const stale = activeVersion !== expectedVersion || restore.error?.data?.code === "CONFLICT";
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !restore.isPending) onClose();
      }}
    >
      <AlertDialogContent className="max-h-[90dvh] overflow-y-auto" finalFocus={finalFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>Restore Version {version}</AlertDialogTitle>
          <AlertDialogDescription>
            Apply these changes to Version {expectedVersion} as a new version. Your current learning
            setting carries forward.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {stale ? (
          <RequestError message="The active version changed. Close this preview and compare again." />
        ) : diff.isPending || diff.isFetching ? (
          <LoadingCard label="Loading comparison" />
        ) : diff.isError ? (
          <RequestError message="Could not compare versions." retry={() => void diff.refetch()} />
        ) : (
          <PreferenceChanges changes={diff.data ?? []} />
        )}
        {restore.isError && !stale ? (
          <RequestError message="Could not restore preferences. Try confirming again." />
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={restore.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={
              stale || diff.isFetching || diff.isError || !diff.data?.length || restore.isPending
            }
            onClick={() =>
              restore.mutate({
                commandId: restore.variables?.commandId ?? crypto.randomUUID(),
                expectedVersion,
                version,
              })
            }
          >
            {restore.isPending ? "Restoring…" : "Confirm restore"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function VersionHistory({ activeVersion }: { activeVersion: number }) {
  const history = useQuery(trpc.persona.history.queryOptions());
  const [comparison, setComparison] = useState<{ version: number; expectedVersion: number } | null>(
    null,
  );
  const trigger = useRef<HTMLButtonElement>(null);

  if (history.isPending) return <LoadingCard label="Loading version history" />;
  if (history.isError) {
    return (
      <RequestError
        message="Could not load version history."
        retry={() => void history.refetch()}
      />
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-lg">Version history</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {history.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No saved versions.</p>
        ) : (
          <ol className="grid gap-3">
            {history.data.map(({ version, source, createdAt }) => (
              <li key={version} className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">Version {version}</p>
                  <p className="text-xs text-muted-foreground">
                    {sources[source]} · <Timestamp value={createdAt} />
                  </p>
                </div>
                {version === activeVersion ? (
                  <Badge variant="secondary">Active</Badge>
                ) : version < activeVersion ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={(event) => {
                      trigger.current = event.currentTarget;
                      setComparison({ version, expectedVersion: activeVersion });
                    }}
                  >
                    Compare version {version}
                  </Button>
                ) : null}
              </li>
            ))}
          </ol>
        )}
        {comparison ? (
          <RestorePreview
            {...comparison}
            activeVersion={activeVersion}
            finalFocus={trigger}
            onClose={() => setComparison(null)}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}
