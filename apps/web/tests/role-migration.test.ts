import { readFile } from "node:fs/promises";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { createDatabase, repoRoot } from "@/server/db/client";
import { auditLogs, roles, userRoles, users } from "@/server/db/schema";

it("maps populated legacy role assignments and retains the history of merged assignments", async () => {
  const connection = createDatabase({ url: "", dataDir: "memory://" });
  const db = connection.db;
  const folder = path.join(repoRoot, "database", "migrations");
  const journal = JSON.parse(await readFile(path.join(folder, "meta", "_journal.json"), "utf8")) as {
    entries: { idx: number; tag: string }[];
  };
  async function apply(tag: string) {
    const source = await readFile(path.join(folder, tag + ".sql"), "utf8");
    for (const statement of source.split("--> statement-breakpoint")) {
      if (statement.trim()) await db.execute(sql.raw(statement));
    }
  }
  try {
    for (const migration of journal.entries.filter(({ idx }) => idx < 5)) await apply(migration.tag);
    const [org] = (await db.execute<{ id: string }>(sql`
      insert into organizations (slug, name, provenance) values ('legacy-test', 'Legacy test', 'SYNTHETIC') returning id
    `)).rows;
    const [user] = (await db.execute<{ id: string }>(sql`
      insert into users (organization_id, email, name, password_hash, provenance)
      values (${org.id}, 'legacy@demo.woodsense.test', 'Legacy', 'test-fixture', 'SYNTHETIC') returning id
    `)).rows;
    await db.execute(sql`insert into roles (code, provenance) select unnest(enum_range(null::role_code)), 'SYNTHETIC'`);
    await db.execute(sql`
      insert into user_roles (organization_id, user_id, role, provenance)
      select ${org.id}, ${user.id}, code, 'SYNTHETIC' from roles
    `);
    await apply(journal.entries.find(({ idx }) => idx === 5)!.tag);
    expect((await db.select().from(roles)).map(({ code }) => code).sort()).toEqual(["ADMIN", "MONITOR", "OFFICER"]);
    expect((await db.select().from(userRoles)).map(({ role }) => role).sort()).toEqual(["ADMIN", "MONITOR", "OFFICER"]);
    expect(await db.select({ id: users.id }).from(users)).toEqual([{ id: user.id }]);
    const audit = await db.select().from(auditLogs).where(eq(auditLogs.action, "MAP_LEGACY_ROLE"));
    expect(audit.map(({ before }) => (before as { role: string }).role).sort())
      .toEqual(["AGGREGATOR", "COLLECTOR", "COMPLIANCE_OFFICER", "FACTORY", "REVIEWER", "VIEWER"]);
    for (const migration of journal.entries.filter(({ idx }) => idx > 5)) await apply(migration.tag);
    expect(await db.select({ id: users.id, farmerId: users.farmerId }).from(users)).toEqual([{ id: user.id, farmerId: null }]);
    expect((await db.select().from(userRoles)).map(({ role }) => role).sort()).toEqual(["ADMIN", "MONITOR", "OFFICER"]);
  } finally { await connection.close(); }
});
