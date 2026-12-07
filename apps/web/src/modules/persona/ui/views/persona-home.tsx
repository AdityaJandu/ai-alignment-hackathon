"use client";

import { Suspense, useId, useState } from "react";
import { QueryErrorBoundary } from "@/components/query-error-boundary";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Separator,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc, useQuery, useQueryClient } from "@/lib/trpc-client";
import { UserMenu } from "@/modules/auth";
import { EvaluationLab } from "@/modules/evaluation/ui/evaluation-lab";
import { FeedbackView } from "@/modules/feedback/ui/views/feedback-view";
import { IntegrationsView } from "@/modules/integrations/ui/views/integrations-view";
import { MemoryPanel } from "@/modules/memory/ui/memory-panel";
import { OnboardingView } from "@/modules/onboarding/ui/views/onboarding-view";
import {
  emptyPreferences,
  type PersonaSnapshot,
  preferenceChanges,
  preferenceLabel,
  preferenceValue,
} from "../../lib/preferences";
import { purgePersona } from "../../lib/queries";
import { EraseProfile } from "../components/erase-profile";
import { ProfileEditor } from "../components/profile-editor";
import { LoadingCard, RequestError } from "../components/request-state";
import { Timestamp } from "../components/timestamp";
import { VersionHistory } from "../components/version-history";

function ProfileView({ profile }: { profile: PersonaSnapshot }) {
  const [base, setBase] = useState<PersonaSnapshot | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const title = useId();
  const preferences = preferenceChanges(emptyPreferences, profile.preferences);

  return (
    <Card role="region" aria-labelledby={title}>
      <CardHeader>
        <CardTitle>
          <h2 id={title} className="text-lg">
            Active profile
          </h2>
        </CardTitle>
        <CardDescription>
          Saved <Timestamp value={profile.createdAt} />
        </CardDescription>
        <CardAction>
          <Badge variant="outline">Version {profile.version}</Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {base ? (
          <ProfileEditor
            base={base}
            activeVersion={profile.version}
            onSaved={(version) => {
              setSaved(version);
              setBase(null);
            }}
            onCancel={() => setBase(null)}
          />
        ) : (
          <>
            {saved !== null ? (
              <p role="status" className="text-sm">
                Changes saved as Version {saved}.
              </p>
            ) : null}
            {preferences.length === 0 ? (
              <p className="text-sm text-muted-foreground">No preferences set.</p>
            ) : (
              <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                {preferences.map(({ field, to }) => (
                  <div key={field}>
                    <dt className="font-medium">{preferenceLabel(field)}</dt>
                    <dd className="text-muted-foreground">{preferenceValue(to)}</dd>
                  </div>
                ))}
              </dl>
            )}
            <p className="text-sm text-muted-foreground">
              Learning proposals are {profile.learning ? "on" : "off"}.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSaved(null);
                setBase(profile);
              }}
            >
              Edit preferences
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function PersonaBody() {
  const status = useQuery(trpc.onboarding.status.queryOptions());
  const profile = useQuery(
    trpc.persona.active.queryOptions(undefined, {
      enabled: status.data?.complete === true,
    }),
  );
  const queryClient = useQueryClient();
  const [erased, setErased] = useState(false);

  if (
    status.isPending ||
    (status.data?.complete && (profile.isPending || (profile.data === null && profile.isFetching)))
  ) {
    return <LoadingCard label="Loading persona" />;
  }
  if (status.isError || (status.data?.complete && profile.isError)) {
    return (
      <RequestError
        message="Could not load your persona."
        retry={() => {
          if (status.isError) void status.refetch();
          else void profile.refetch();
        }}
      />
    );
  }
  if (!status.data?.complete || !profile.data) {
    return (
      <div className="space-y-4">
        {erased ? (
          <Alert role="status">
            <AlertDescription>Profile erased. You can create a new profile below.</AlertDescription>
          </Alert>
        ) : null}
        <OnboardingView onComplete={() => setErased(false)} />
      </div>
    );
  }

  return (
    <Tabs defaultValue="profile" className="gap-4">
      <TabsList aria-label="Persona settings" className="h-auto flex-wrap justify-start">
        <TabsTrigger value="profile">Profile</TabsTrigger>
        <TabsTrigger value="feedback">Feedback</TabsTrigger>
        <TabsTrigger value="connections">Connections</TabsTrigger>
        <TabsTrigger value="memory">Memory</TabsTrigger>
        <TabsTrigger value="evaluation">Evaluation</TabsTrigger>
      </TabsList>
      <TabsContent value="profile" className="space-y-4">
        <ProfileView profile={profile.data} />
        <VersionHistory activeVersion={profile.data.version} />
        <EraseProfile
          onErased={async () => {
            setErased(true);
            await purgePersona(queryClient);
          }}
        />
      </TabsContent>
      <TabsContent value="feedback">
        <FeedbackView profile={profile.data} />
      </TabsContent>
      <TabsContent value="connections">
        <IntegrationsView />
      </TabsContent>
      <TabsContent value="memory">
        <MemoryPanel />
      </TabsContent>
      <TabsContent value="evaluation">
        <EvaluationLab />
      </TabsContent>
    </Tabs>
  );
}

export function PersonaHome() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-heading text-2xl font-semibold tracking-tight">Persona OS</h1>
          <Suspense fallback={<Skeleton className="h-7 w-28" />}>
            <QueryErrorBoundary>
              <UserMenu />
            </QueryErrorBoundary>
          </Suspense>
        </header>
        <Separator />
        <PersonaBody />
      </div>
    </main>
  );
}
