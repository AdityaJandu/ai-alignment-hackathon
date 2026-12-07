import { type FormEvent, useId, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Field,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  Input,
  Separator,
} from "@/components/ui";
import {
  type RouterInputs,
  trpc,
  trpcClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@/lib/trpc-client";
import { LoadingCard, RequestError } from "@/modules/persona/ui/components/request-state";
import { Timestamp } from "@/modules/persona/ui/components/timestamp";

type IssueInput = RouterInputs["integrations"]["issue"];
type Scope = IssueInput["scopes"][number];
type TokenCommand = { kind: "issue"; input: IssueInput } | { kind: "rotate"; id: string };

const scopeOptions = [
  { value: "persona:read", label: "Read persona preferences" },
  { value: "feedback:submit", label: "Submit feedback for review" },
  { value: "memory:read", label: "Read approved memories" },
] as const satisfies ReadonlyArray<{ value: Scope; label: string }>;

function TokenDisclosure({
  token,
  label,
  onDismiss,
}: {
  token: string;
  label: string;
  onDismiss: () => void;
}) {
  const id = useId();
  const [copyStatus, setCopyStatus] = useState<"copied" | "failed" | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(token);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  }

  return (
    <Card role="region" aria-label="One-time connection token">
      <CardHeader>
        <CardTitle>
          <h2 className="text-lg">One-time connection token</h2>
        </CardTitle>
        <CardDescription>Copy the token for {label} before closing this panel.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor={id}>Connection token</FieldLabel>
            <Input
              id={id}
              value={token}
              readOnly
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
              onFocus={(event) => event.currentTarget.select()}
            />
          </Field>
        </FieldGroup>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => void copy()}>
            Copy token
          </Button>
          <Button type="button" variant="outline" onClick={onDismiss}>
            Dismiss token
          </Button>
        </div>
        {copyStatus === "copied" ? (
          <p role="status" className="text-sm">
            Token copied.
          </p>
        ) : null}
        {copyStatus === "failed" ? (
          <RequestError message="Clipboard access failed. Select the token and copy it manually." />
        ) : null}
      </CardContent>
    </Card>
  );
}

export function IntegrationsView() {
  const queryClient = useQueryClient();
  const setup = useQuery(trpc.integrations.setup.queryOptions());
  const connections = useQuery(trpc.integrations.list.queryOptions());
  const [disclosure, setDisclosure] = useState<{ token: string; label: string } | null>(null);
  const [label, setLabel] = useState("");
  const [scopes, setScopes] = useState<Scope[]>(["persona:read"]);
  const id = useId();
  const refresh = () => queryClient.invalidateQueries(trpc.integrations.list.queryFilter());
  const tokenMutation = useMutation({
    mutationKey: trpc.integrations.pathKey(),
    gcTime: 0,
    mutationFn: async (command: TokenCommand) => {
      const { token, connection } =
        command.kind === "issue"
          ? await trpcClient.integrations.issue.mutate(command.input)
          : await trpcClient.integrations.rotate.mutate({ id: command.id });
      // TanStack receives only safe metadata from this mutation.
      setDisclosure({ token, label: connection.label });
      return connection;
    },
    onSuccess: (_, command) => {
      if (command.kind === "issue") setLabel("");
    },
    onSettled: refresh,
  });
  const revoke = useMutation(trpc.integrations.revoke.mutationOptions({ onSettled: refresh }));
  const changingConnection = tokenMutation.isPending || revoke.isPending;
  const url = setup.data?.enabled ? setup.data.url : null;

  function requestToken(command: TokenCommand) {
    if (changingConnection) return;
    setDisclosure(null);
    revoke.reset();
    void tokenMutation.mutateAsync(command).then(
      () => tokenMutation.reset(),
      () => {},
    );
  }

  function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (url && label.trim() && scopes.length > 0) {
      requestToken({ kind: "issue", input: { label: label.trim(), scopes } });
    }
  }

  return (
    <div className="space-y-4">
      {disclosure ? (
        <TokenDisclosure {...disclosure} onDismiss={() => setDisclosure(null)} />
      ) : null}
      {tokenMutation.isError ? (
        <RequestError message="Could not confirm the new token. Check your connections before retrying." />
      ) : null}
      {revoke.isError ? (
        <RequestError message="Could not revoke the connection. Try again." />
      ) : null}
      {setup.isPending ? (
        <LoadingCard label="Loading connection setup" />
      ) : setup.isError ? (
        <RequestError
          message="Could not load connection setup."
          retry={() => void setup.refetch()}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2 className="text-lg">Connect an MCP client</h2>
            </CardTitle>
            <CardDescription>
              {url
                ? "Issue a scoped demo token to connect your editor."
                : "Connection setup is disabled on this deployment."}
            </CardDescription>
          </CardHeader>
          {url ? (
            <CardContent className="space-y-4">
              <form onSubmit={issue} className="space-y-4">
                <FieldSet disabled={changingConnection} className="gap-4">
                  <FieldGroup>
                    <Field>
                      <FieldLabel htmlFor={`${id}-label`}>Connection label</FieldLabel>
                      <Input
                        id={`${id}-label`}
                        maxLength={60}
                        value={label}
                        placeholder="e.g. Zed"
                        onChange={(event) => setLabel(event.currentTarget.value)}
                      />
                    </Field>
                  </FieldGroup>
                  <FieldSet>
                    <FieldLegend>Permissions</FieldLegend>
                    <FieldGroup className="gap-3">
                      {scopeOptions.map(({ value, label: scopeLabel }) => (
                        <Field key={value} orientation="horizontal">
                          <Checkbox
                            id={`${id}-${value}`}
                            checked={scopes.includes(value)}
                            disabled={changingConnection}
                            onCheckedChange={(checked) =>
                              setScopes((current) =>
                                checked
                                  ? [...current, value]
                                  : current.filter((scope) => scope !== value),
                              )
                            }
                          />
                          <FieldLabel htmlFor={`${id}-${value}`}>{scopeLabel}</FieldLabel>
                        </Field>
                      ))}
                    </FieldGroup>
                  </FieldSet>
                </FieldSet>
                <Button
                  type="submit"
                  disabled={changingConnection || !label.trim() || scopes.length === 0}
                >
                  {tokenMutation.isPending && tokenMutation.variables?.kind === "issue"
                    ? "Issuing…"
                    : "Issue connection"}
                </Button>
              </form>
              <Separator />
              <h3 className="font-medium">Set up Zed</h3>
              <p className="text-sm text-muted-foreground">
                In Zed, open Settings → AI → MCP Servers → Add Remote Server. Use this example in
                your local user settings and replace the token placeholder there.
              </p>
              <section aria-label="Zed settings example">
                <pre className="overflow-x-auto text-xs">
                  <code>
                    {JSON.stringify(
                      {
                        context_servers: {
                          "persona-os": {
                            url,
                            headers: { Authorization: "Bearer <YOUR_CONNECTION_TOKEN>" },
                          },
                        },
                      },
                      null,
                      2,
                    )}
                  </code>
                </pre>
              </section>
              <p className="text-sm text-muted-foreground">
                Call <code>get_context</code> in a new Zed thread to check the active version. To
                disconnect, revoke the connection here and remove its server from Zed.
              </p>
            </CardContent>
          ) : null}
        </Card>
      )}
      {connections.isPending ? (
        <LoadingCard label="Loading connections" />
      ) : connections.isError ? (
        <RequestError
          message="Could not load connections."
          retry={() => void connections.refetch()}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2 className="text-lg">Your connections</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {connections.data.length === 0 ? (
              <p className="text-sm text-muted-foreground">No connections yet.</p>
            ) : (
              <ul className="space-y-4">
                {connections.data.map((connection, index) => (
                  <li key={connection.id} className="space-y-3">
                    {index > 0 ? <Separator /> : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{connection.label}</p>
                      <Badge variant="secondary">
                        {connection.revokedAt
                          ? "Revoked"
                          : Date.parse(connection.expiresAt) <= Date.now()
                            ? "Expired"
                            : "Active"}
                      </Badge>
                    </div>
                    <p className="break-words font-mono text-xs text-muted-foreground">
                      {connection.scopes.join(", ")}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Issued <Timestamp value={connection.issuedAt} /> · Expires{" "}
                      <Timestamp value={connection.expiresAt} />
                    </p>
                    {!connection.revokedAt ? (
                      <div className="flex flex-wrap items-center gap-2">
                        {url ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            title="Replaces the current token immediately"
                            disabled={changingConnection}
                            onClick={() => requestToken({ kind: "rotate", id: connection.id })}
                          >
                            Rotate token
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          disabled={changingConnection}
                          onClick={() => {
                            setDisclosure(null);
                            tokenMutation.reset();
                            revoke.mutate({ id: connection.id });
                          }}
                        >
                          Revoke
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
