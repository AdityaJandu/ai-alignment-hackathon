import { getTableConfig } from "drizzle-orm/pg-core";
import { expect, it } from "vitest";
import * as schema from "../src/schema";

it("indexes context, expiry, and same-owner cascade lookups", () => {
  expect(schema).toHaveProperty("memories");
  const config = getTableConfig(schema.memories);
  expect(
    config.foreignKeys.map((fk) => ({
      columns: fk.reference().columns.map((column) => column.name),
      referencedColumns: fk.reference().foreignColumns.map((column) => column.name),
      onDelete: fk.onDelete,
    })),
  ).toEqual(
    expect.arrayContaining([
      {
        columns: ["user_id", "project_id"],
        referencedColumns: ["user_id", "id"],
        onDelete: "cascade",
      },
      {
        columns: ["user_id", "superseded_by"],
        referencedColumns: ["user_id", "id"],
        onDelete: "cascade",
      },
    ]),
  );
  expect(config.indexes.map(({ config: index }) => index.name)).toEqual(
    expect.arrayContaining([
      "memories_context_idx",
      "memories_expiry_idx",
      "memories_owner_project_idx",
    ]),
  );
});
