import { closeDb } from "@persona-os/db";
import { buildServer } from "./app";

export { buildServer };

if (import.meta.main) {
  const server = await buildServer();
  server.addHook("onClose", closeDb);
  const shutdown = () => {
    void server.close().catch(() => {
      server.log.error("Server shutdown failed");
      process.exitCode = 1;
    });
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);

  await server.listen({
    port: Number(process.env.PORT ?? 4000),
    host: process.env.HOST ?? "0.0.0.0",
  });
}
