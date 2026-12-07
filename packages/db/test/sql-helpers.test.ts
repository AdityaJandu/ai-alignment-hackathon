import { type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  DEFAULT_ROLE,
  normalizeRole,
  rowCount,
  setTenantRole,
  setTenantSession,
  setUserSession,
  type TenantContext,
} from "../src";

const dialect = new PgDialect();
const contexts: TenantContext[] = [
  { organizationId: "org-1", userId: "user-1", role: "admin" },
  { organizationId: "org-2" },
  { organizationId: "org-3'); SELECT 1; --", userId: "user'3", role: "member" },
];

describe("Tenant SQL helpers", () => {
  it("assumes the tenant-scoped role so row-level security is evaluated", () => {
    const query = dialect.sqlToQuery(setTenantRole());

    expect(query.sql).toBe('SET LOCAL ROLE "app_user"');
    expect(query.params).toEqual([]);
  });

  it.each(contexts)("sets current and legacy tenant settings transaction-locally", (ctx) => {
    const query = dialect.sqlToQuery(setTenantSession(ctx));
    expect(query.sql).toContain("set_config('app.current_organization_id', $1, true)");
    expect(query.sql).toContain("set_config('app.organization_id', $2, true)");
    expect(query.sql).toContain("set_config('app.user_id', $3, true)");
    expect(query.sql).toContain("set_config('app.user_role', $4, true)");
    expect(query.params).toEqual([
      ctx.organizationId,
      ctx.organizationId,
      ctx.userId ?? "",
      normalizeRole(ctx.role),
    ]);
    expect(query.sql).not.toContain(ctx.organizationId);
  });

  it("writes the same role to app.user_role that the viewer cache keys use", () => {
    expect(normalizeRole(undefined)).toBe(DEFAULT_ROLE);
    expect(normalizeRole("admin")).toBe("admin");

    const query = dialect.sqlToQuery(setTenantSession({ organizationId: "org-9" }));
    expect(query.params).toEqual(["org-9", "org-9", "", DEFAULT_ROLE]);
  });

  it("sets user session parameters properly", () => {
    const query = dialect.sqlToQuery(setUserSession({ userId: "u-123", role: "member" }));
    expect(query.sql).toContain("set_config('app.user_id', $1, true)");
    expect(query.params).toEqual(["u-123", "member"]);
  });

  it("exports an integer row count expression for aggregate queries", () => {
    expect(dialect.sqlToQuery(rowCount)).toMatchObject({
      sql: "count(*)::integer",
      params: [],
    });
    expectTypeOf<typeof rowCount>().toEqualTypeOf<SQL<number>>();
  });
});
