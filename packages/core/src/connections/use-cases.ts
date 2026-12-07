import { AppError } from "@persona-os/platform/errors";
import {
  type Connection,
  type connectionIdSchema,
  issueConnectionSchema,
} from "@persona-os/shared";
import type { z } from "zod";
import { requireBrowser } from "../persona/model";
import type { Actor } from "../persona/ports";
import { localPolicy } from "../policy/local";

export type ConnectionRecord = Connection & { audience: string; digest: string };
export type ConnectionActor = Extract<Actor, { kind: "connection" }>;

export interface ConnectionWriter {
  hasProfile(): Promise<boolean>;
  countActive(now: Date): Promise<number>;
  get(id: string): Promise<Connection | null>;
  save(value: ConnectionRecord): Promise<void>;
  revoke(id: string, at: Date): Promise<Connection>;
}

export interface ConnectionStore {
  list(userId: string): Promise<Connection[]>;
  write<T>(userId: string, work: (tx: ConnectionWriter) => Promise<T>): Promise<T>;
  verify(input: { id: string; digest: string; audience: string }): Promise<ConnectionActor | null>;
}

const tokenPattern = /^pso_([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;
const TTL_MS = 24 * 60 * 60 * 1000;

export function createConnectionUseCases({
  store,
  resource,
  now,
  digest,
  random,
}: {
  store: ConnectionStore;
  resource: string | null;
  now: () => Date;
  digest: (secret: string) => string;
  random: (bytes: number) => string;
}) {
  function requireEnabled() {
    if (!resource) throw AppError.forbidden("Demo connections are disabled.");
    return resource;
  }

  async function issue(
    tx: ConnectionWriter,
    input: Pick<Connection, "id" | "label" | "scopes">,
    audience: string,
  ) {
    const started = now();
    const secret = random(32);
    const connection: Connection = {
      ...input,
      issuedAt: started.toISOString(),
      expiresAt: new Date(started.getTime() + TTL_MS).toISOString(),
      revokedAt: null,
    };
    await tx.save({ ...connection, digest: digest(secret), audience });
    return { connection, token: `pso_${connection.id}.${secret}` };
  }

  return {
    setup(actor: Actor) {
      requireBrowser(actor);
      return { enabled: resource !== null, url: resource };
    },

    list(actor: Actor) {
      requireBrowser(actor);
      return store.list(actor.userId);
    },

    issue(actor: Actor, input: z.output<typeof issueConnectionSchema>) {
      requireBrowser(actor);
      const audience = requireEnabled();
      const parsed = issueConnectionSchema.parse(input);
      const label = localPolicy.note(parsed.label);
      if (!label.allowed)
        throw AppError.badRequest("Choose a connection name without private details.");
      return store.write(actor.userId, async (tx) => {
        if (!(await tx.hasProfile())) throw AppError.notFound("Complete onboarding first.");
        if ((await tx.countActive(now())) >= 5)
          throw AppError.conflict("Revoke an active connection before adding another.");
        return issue(tx, { id: random(16), label: label.value, scopes: parsed.scopes }, audience);
      });
    },

    rotate(actor: Actor, input: z.output<typeof connectionIdSchema>) {
      requireBrowser(actor);
      const audience = requireEnabled();
      return store.write(actor.userId, async (tx) => {
        const saved = await tx.get(input.id);
        if (!saved || saved.revokedAt) throw AppError.notFound("Connection unavailable.");
        if (Date.parse(saved.expiresAt) <= now().getTime() && (await tx.countActive(now())) >= 5) {
          throw AppError.conflict("Revoke an active connection before rotating this one.");
        }
        return issue(tx, { id: saved.id, label: saved.label, scopes: saved.scopes }, audience);
      });
    },

    revoke(actor: Actor, input: z.output<typeof connectionIdSchema>) {
      requireBrowser(actor);
      return store.write(actor.userId, async (tx) => {
        const saved = await tx.get(input.id);
        if (!saved) throw AppError.notFound("Connection unavailable.");
        return saved.revokedAt ? saved : tx.revoke(input.id, now());
      });
    },

    async verify(token: string): Promise<ConnectionActor | null> {
      if (!resource) return null;
      const parts = tokenPattern.exec(token);
      if (!parts?.[1] || !parts[2]) return null;
      return store.verify({ id: parts[1], digest: digest(parts[2]), audience: resource });
    },
  };
}

export type ConnectionUseCases = ReturnType<typeof createConnectionUseCases>;
