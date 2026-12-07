import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

// Next loads app-local env first. Fill in shared values for the server-side auth routes.
const workspaceEnv = resolve(__dirname, "../../.env");
if (existsSync(workspaceEnv)) process.loadEnvFile(workspaceEnv);

/**
 * Next.js configuration for the Persona OS Web Dashboard.
 * Injects safe build-time dummy values during `next build` page collection
 * so missing CI secrets do not abort static analysis, while preserving
 * strict runtime validation in production.
 */
const config = (phase: string): NextConfig => {
  if (phase === PHASE_PRODUCTION_BUILD) {
    process.env.BETTER_AUTH_SECRET =
      process.env.BETTER_AUTH_SECRET?.trim() || "build-placeholder-better-auth-secret-32-chars";
    process.env.NEXT_PUBLIC_APP_URL =
      process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";
    process.env.BETTER_AUTH_URL = process.env.BETTER_AUTH_URL?.trim() || "http://localhost:4000";
  }

  return {
    transpilePackages: ["@persona-os/shared", "@persona-os/api-client"],
    turbopack: {
      rules: {
        "*.css": {
          loaders: ["@tailwindcss/turbopack"],
          as: "*.css",
        },
      },
    },
    async rewrites() {
      const apiServer = process.env.INTERNAL_API_URL ?? "http://localhost:4000";
      return [
        {
          source: "/trpc/:path*",
          destination: `${apiServer}/trpc/:path*`,
        },
      ];
    },
  };
};

export default config;
