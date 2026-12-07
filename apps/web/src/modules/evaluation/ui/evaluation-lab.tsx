"use client";

import { useState } from "react";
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
} from "@/components/ui";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { type RouterOutputs, trpc, useMutation, useQuery, useQueryClient } from "@/lib/trpc-client";

const conditionNames = { baseline: "Baseline", v1: "Version 1", v2: "Version 2" };
type Run = RouterOutputs["evaluation"]["get"];

export function EvaluationRunView({ run }: { run: Run }) {
  const { model, status, rubricVersion, datasetVersion, counts, trials } = run;
  const unavailable = trials.filter((trial) => trial.status !== "ok");
  const groups = Object.entries(conditionNames)
    .map(([condition, name]) => ({
      condition,
      name,
      trials: trials.filter((trial) => trial.condition === condition),
    }))
    .filter((group) => group.trials.length > 0);
  return (
    <section className="space-y-3" aria-label="Evaluation results">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium">{model.id}</h3>
        <Badge variant="outline">{status}</Badge>
      </div>
      <p className="text-sm text-muted-foreground">
        {model.kind} · {model.revision} · {model.runtime} · {datasetVersion} · {rubricVersion}
      </p>
      <p className="text-sm">
        {counts.succeeded} of {counts.planned} trials completed. Results cover synthetic cases in
        the {run.selection.suite} suite.
      </p>
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        {groups.map((group) => {
          const checks = group.trials.flatMap((trial) => trial.checks);
          const passed = checks.filter((check) => check.passed).length;
          return (
            <div key={group.condition}>
              <dt className="font-medium">{group.name}</dt>
              <dd>
                {group.trials.filter((trial) => trial.status === "ok").length} of{" "}
                {group.trials.length} trials
              </dd>
              <dd className="text-muted-foreground">
                {checks.length
                  ? `${passed} of ${checks.length} rubric checks passed`
                  : "No scored checks"}
              </dd>
            </div>
          );
        })}
      </dl>
      {unavailable.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">
            Incomplete trials ({unavailable.length})
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {unavailable.map((trial) => (
              <li key={`${trial.caseId}-${trial.condition}-${trial.repetition}`}>
                {trial.caseId} · {conditionNames[trial.condition]} ·{" "}
                {trial.status.replaceAll("_", " ")}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

export function EvaluationLab() {
  const query = useQueryClient();
  const runs = useQuery(trpc.evaluation.list.queryOptions());
  const [selected, setSelected] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const runId = selected ?? runs.data?.[0]?.runId;
  const run = useQuery(
    trpc.evaluation.get.queryOptions({ runId: runId ?? "" }, { enabled: !!runId }),
  );
  const load = useMutation(
    trpc.evaluation.importRun.mutationOptions({
      onSuccess: async (result) => {
        query.setQueryData(trpc.evaluation.get.queryKey({ runId: result.runId }), result);
        setSelected(result.runId);
        await query.invalidateQueries(trpc.evaluation.list.queryFilter());
      },
    }),
  );
  const remove = useMutation(
    trpc.evaluation.remove.mutationOptions({
      onSuccess: async (_, input) => {
        await query.invalidateQueries(trpc.evaluation.list.queryFilter());
        query.removeQueries(trpc.evaluation.get.queryFilter(input));
        setSelected(undefined);
      },
    }),
  );

  async function importFile(file: File) {
    setNotice(undefined);
    if (file.size > 250_000) {
      setNotice("Choose a synthetic evaluation manifest smaller than 250 KB.");
      return;
    }
    try {
      await load.mutateAsync({ manifest: await file.text() });
    } catch {
      setNotice("Could not import this synthetic evaluation manifest.");
    }
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="font-medium">Evaluation lab</h2>
        <CardDescription>
          Import a synthetic run manifest to compare results from the local runner.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Field>
          <FieldLabel htmlFor="evaluation-file">Run manifest</FieldLabel>
          <Input
            id="evaluation-file"
            type="file"
            accept=".json,application/json"
            disabled={load.isPending}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void importFile(file);
            }}
          />
        </Field>
        {notice ? (
          <Alert variant="destructive">
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        ) : null}
        {runs.isPending ? <p role="status">Loading runs…</p> : null}
        {runs.isError ? (
          <Button variant="outline" onClick={() => void runs.refetch()}>
            Retry loading runs
          </Button>
        ) : null}
        {!runs.isPending && !runs.isError && !runs.data?.length ? (
          <p className="text-sm text-muted-foreground">No runs imported.</p>
        ) : null}
        {runs.data?.length ? (
          <Field>
            <FieldLabel htmlFor="evaluation-run">Saved run</FieldLabel>
            <NativeSelect
              id="evaluation-run"
              value={runId}
              onChange={(event) => setSelected(event.currentTarget.value)}
            >
              {runs.data.map((item) => (
                <NativeSelectOption key={item.runId} value={item.runId}>
                  {item.model.id} · {item.completedAt.slice(0, 10)} · {item.status}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        ) : null}
        {runId && run.isPending ? <p role="status">Loading result…</p> : null}
        {run.isError ? (
          <Button variant="outline" onClick={() => void run.refetch()}>
            Retry loading result
          </Button>
        ) : null}
        {run.data ? (
          <>
            <EvaluationRunView run={run.data} />
            <Button
              variant="outline"
              disabled={remove.isPending}
              onClick={() => remove.mutate({ runId: run.data.runId })}
            >
              Remove imported run
            </Button>
          </>
        ) : null}
        {remove.isError ? (
          <Alert variant="destructive">
            <AlertDescription>Could not remove the run.</AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}
