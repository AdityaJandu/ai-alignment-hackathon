import { Redis } from "@upstash/redis";

const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;

/**
 * Shared Upstash Redis REST client.
 * Falls back to placeholder credentials in local dev or test environments
 * where a live Redis connection is not provisioned.
 */
export const redis = new Redis({
  url: url || "https://placeholder-upstash.io",
  token: token || "placeholder_token",
});

/**
 * Indicates whether live Redis credentials are configured in the environment.
 * Cache and rate limiters check this flag to bypass network calls in tests
 * or fallback gracefully when Redis is unavailable.
 */
export const isRedisConfigured = Boolean(
  url && token && !url.includes("placeholder") && !url.includes("your-database"),
);
