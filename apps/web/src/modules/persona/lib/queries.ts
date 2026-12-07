import { type QueryClient, trpc } from "@/lib/trpc-client";

export function refreshPersona(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries(trpc.persona.pathFilter()),
    queryClient.invalidateQueries(trpc.feedback.pending.queryFilter()),
  ]);
}

export async function purgePersona(queryClient: QueryClient) {
  const routers = [
    trpc.onboarding,
    trpc.persona,
    trpc.feedback,
    trpc.integrations,
    trpc.evaluation,
    trpc.memory,
  ];
  await Promise.all(routers.map((router) => queryClient.cancelQueries(router.pathFilter())));

  queryClient.setQueryData(trpc.persona.active.queryKey(), null);
  queryClient.setQueryData(trpc.onboarding.status.queryKey(), { complete: false });
  queryClient.removeQueries(trpc.persona.history.queryFilter());
  queryClient.removeQueries(trpc.persona.diff.queryFilter());
  queryClient.removeQueries(trpc.feedback.pathFilter());
  queryClient.removeQueries(trpc.integrations.pathFilter());
  queryClient.removeQueries(trpc.evaluation.pathFilter());
  queryClient.removeQueries(trpc.memory.pathFilter());

  const cache = queryClient.getMutationCache();
  for (const router of routers) {
    for (const mutation of cache.findAll({ mutationKey: router.pathKey() })) {
      cache.remove(mutation);
    }
  }
  await queryClient.invalidateQueries({
    ...trpc.onboarding.status.queryFilter(),
    refetchType: "none",
  });
}
