"use client";

import { useId, useState } from "react";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  Field,
  FieldLabel,
  Input,
  Separator,
  Textarea,
} from "@/components/ui";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { type RouterOutputs, trpc, useMutation, useQuery, useQueryClient } from "@/lib/trpc-client";

type Memory = RouterOutputs["memory"]["detail"];

export function MemoryPanel() {
  const prefix = useId();
  const queryClient = useQueryClient();
  const query = useQuery(trpc.memory.list.queryOptions());
  const refresh = () => queryClient.invalidateQueries(trpc.memory.pathFilter());
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [project, setProject] = useState("");
  const [expiry, setExpiry] = useState("");
  const [kind, setKind] = useState<Memory["kind"]>("semantic");
  const [editing, setEditing] = useState<Memory | null>(null);
  const [deletion, setDeletion] = useState<{ id: string; kind: "memory" | "project" }>();

  const create = useMutation(
    trpc.memory.createProject.mutationOptions({
      onSuccess: async () => {
        setName("");
        await refresh();
      },
    }),
  );
  const submit = useMutation(
    trpc.memory.propose.mutationOptions({
      onSuccess: async () => {
        setText("");
        setExpiry("");
        await refresh();
      },
    }),
  );
  const correct = useMutation(
    trpc.memory.correct.mutationOptions({
      onSuccess: async () => {
        setEditing(null);
        setText("");
        setExpiry("");
        await refresh();
      },
    }),
  );
  const approve = useMutation(trpc.memory.approve.mutationOptions({ onSuccess: refresh }));
  const remove = useMutation(
    trpc.memory.delete.mutationOptions({
      onSuccess: async () => {
        setDeletion(undefined);
        await refresh();
      },
    }),
  );
  const removeProject = useMutation(
    trpc.memory.deleteProject.mutationOptions({
      onSuccess: async () => {
        setDeletion(undefined);
        setProject("");
        await refresh();
      },
    }),
  );
  const actions = [create, submit, correct, approve, remove, removeProject];
  const busy = actions.some((action) => action.isPending);
  const error = actions.find((action) => action.error)?.error;

  return (
    <Card>
      <CardHeader>
        <h2 className="font-medium">Memory</h2>
        <CardDescription>
          Review notes before an authorized editor can retrieve them.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            create.mutate({ id: crypto.randomUUID(), label: name });
          }}
        >
          <Field className="w-auto grow">
            <FieldLabel htmlFor={`${prefix}-project-name`}>Project name</FieldLabel>
            <Input
              id={`${prefix}-project-name`}
              value={name}
              required
              maxLength={80}
              onChange={(event) => setName(event.currentTarget.value)}
            />
          </Field>
          <Button variant="outline" type="submit" disabled={busy || !name.trim()}>
            Add project
          </Button>
        </form>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            const draft = {
              text,
              consent: true as const,
              kind,
              expiresAt: expiry ? new Date(`${expiry}T00:00:00`).toISOString() : null,
            };
            if (editing)
              correct.mutate({
                ...draft,
                id: editing.id,
                replacementId: crypto.randomUUID(),
                task: editing.task,
                confidence: editing.confidence,
              });
            else submit.mutate({ ...draft, id: crypto.randomUUID(), projectId: project || null });
          }}
        >
          <Field>
            <FieldLabel htmlFor={`${prefix}-note`}>
              {editing ? "Corrected note" : "New note"}
            </FieldLabel>
            <Textarea
              id={`${prefix}-note`}
              value={text}
              required
              maxLength={800}
              onChange={(event) => setText(event.currentTarget.value)}
            />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Field className="w-auto">
              <FieldLabel htmlFor={`${prefix}-scope`}>Scope</FieldLabel>
              <NativeSelect
                id={`${prefix}-scope`}
                disabled={editing !== null}
                value={project}
                onChange={(event) => setProject(event.currentTarget.value)}
              >
                <NativeSelectOption value="">Personal</NativeSelectOption>
                {query.data?.projects.map((item) => (
                  <NativeSelectOption key={item.id} value={item.id}>
                    {item.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field className="w-auto">
              <FieldLabel htmlFor={`${prefix}-kind`}>Type</FieldLabel>
              <NativeSelect
                id={`${prefix}-kind`}
                value={kind}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  if (value === "profile" || value === "semantic" || value === "episodic")
                    setKind(value);
                }}
              >
                <NativeSelectOption value="semantic">Reference</NativeSelectOption>
                <NativeSelectOption value="profile">Profile fact</NativeSelectOption>
                <NativeSelectOption value="episodic">Past decision</NativeSelectOption>
              </NativeSelect>
            </Field>
            <Field className="w-auto">
              <FieldLabel htmlFor={`${prefix}-expiry`}>Expiry date (optional)</FieldLabel>
              <Input
                id={`${prefix}-expiry`}
                type="date"
                value={expiry}
                onChange={(event) => setExpiry(event.currentTarget.value)}
              />
            </Field>
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy || !text.trim()}>
              {editing ? "Submit correction for review" : "Save note for review"}
            </Button>
            {editing ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setEditing(null);
                  setText("");
                  setExpiry("");
                }}
              >
                Cancel correction
              </Button>
            ) : null}
          </div>
        </form>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error.message}</AlertDescription>
          </Alert>
        ) : null}
        <Separator />
        {query.isPending ? <p role="status">Loading memories…</p> : null}
        {query.isError ? (
          <Button variant="outline" onClick={() => void query.refetch()}>
            Retry loading memories
          </Button>
        ) : null}
        {query.data?.records.length === 0 ? (
          <p className="text-sm text-muted-foreground">No saved notes.</p>
        ) : null}
        <ul className="space-y-3">
          {query.data?.records.map((item) => (
            <li key={item.id} className="space-y-2">
              <p className="whitespace-pre-wrap break-words">{item.text}</p>
              <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <Badge variant="outline">{item.status}</Badge>
                <span>
                  User note ·{" "}
                  {query.data.projects.find((scope) => scope.id === item.projectId)?.label ??
                    "Personal"}
                </span>
                {item.expiresAt ? <span>Expires {item.expiresAt.slice(0, 10)}</span> : null}
                {item.status === "pending" && item.reviewUntil ? (
                  <span>Review by {item.reviewUntil.slice(0, 10)}</span>
                ) : null}
              </p>
              <div className="flex flex-wrap gap-2">
                {item.status === "pending" ? (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => approve.mutate({ id: item.id, consent: true })}
                  >
                    Approve memory
                  </Button>
                ) : null}
                {item.status !== "superseded" ? (
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      setEditing(item);
                      setText(item.text);
                      setProject(item.projectId ?? "");
                      setKind(item.kind);
                      setExpiry(item.expiresAt?.slice(0, 10) ?? "");
                    }}
                  >
                    Correct memory
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setDeletion({ id: item.id, kind: "memory" })}
                >
                  Delete memory
                </Button>
              </div>
            </li>
          ))}
        </ul>
        {query.data?.projects.length ? (
          <ul className="space-y-2 text-sm" aria-label="Projects">
            {query.data.projects.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-2">
                <span>{item.label}</span>
                <code className="break-all text-xs text-muted-foreground">{item.id}</code>
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setDeletion({ id: item.id, kind: "project" })}
                >
                  Delete project
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        {deletion ? (
          <Alert>
            <AlertDescription className="flex flex-wrap items-center gap-2">
              {deletion.kind === "project"
                ? "Delete this project and its notes?"
                : "Delete this memory and any earlier versions it replaced?"}
              <Button
                variant="destructive"
                disabled={busy}
                onClick={() => {
                  const action = deletion.kind === "project" ? removeProject : remove;
                  action.mutate({ id: deletion.id });
                }}
              >
                Confirm deletion
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => setDeletion(undefined)}>
                Cancel
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}
