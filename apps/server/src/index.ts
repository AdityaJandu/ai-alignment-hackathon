/**
 * Production HTTP and Webhook server entrypoint.
 * Boots Fastify server instance, attaches shutdown hooks, and binds to network port.
 */
import { buildServer } from "./app";

const server = await buildServer();

const shutdown = () => {
  void server.close().catch((err: unknown) => {
    server.log.error({ err }, "Server shutdown failed");
    process.exitCode = 1;
  });
};
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);

const port = Number(process.env.PORT ?? 4000);
await server.listen({ port, host: "0.0.0.0" });
server.log.info(`Webhook Gateway ready at http://localhost:${port}/webhooks/nango`);
