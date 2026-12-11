import { randomBytes } from "node:crypto";
import { hash } from "bcryptjs";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { signIn } from "@/server/auth/sessions";
import { createDatabase } from "@/server/db/client";
import { cropSeasons, farmers, organizations, plots, roles, suppliers, transactions, userRoles, users } from "@/server/db/schema";
import { migrateDatabase } from "../../../database/migrate";

const connection = createDatabase({ url: "", dataDir: "memory://" });
const db = connection.db;
const provenance = "MOCK";
const email = "account@example.test";
const password = randomBytes(18).toString("base64url");
const wrongPassword = randomBytes(18).toString("base64url");
let orgA: string;
let orgB: string;

beforeAll(async () => {
  await migrateDatabase(connection);
  const [a, b] = await db.insert(organizations).values([
    { slug: "org-a", name: "A", provenance },
    { slug: "org-b", name: "B", provenance },
  ]).returning();
  orgA = a.id;
  orgB = b.id;
  const [account] = await db.insert(users).values({
    organizationId: orgA, provenance, email, name: "Account", passwordHash: await hash(password, 4),
  }).returning();
  await db.insert(roles).values({ code: "ADMIN", provenance });
  await db.insert(userRoles).values({ organizationId: orgA, provenance, userId: account.id, role: "ADMIN" });
});

afterAll(async () => { await connection.close(); });

it("shares a ten-attempt IP limit between independently loaded auth modules", async () => {
  vi.resetModules();
  const { signIn: otherInstance } = await import("@/server/auth/sessions");
  const ip = "192.0.2.1";
  const results = await Promise.allSettled(Array.from({ length: 11 }, (_, i) =>
    (i % 2 === 0 ? signIn : otherInstance)(db, {}, ip),
  ));
  expect(results.map((result) => result.status === "rejected" ? result.reason.status : 200).sort())
    .toEqual([...Array<number>(10).fill(400), 429]);
  expect(results).toContainEqual(expect.objectContaining({
    status: "rejected",
    reason: expect.objectContaining({ status: 429, message: "ทำรายการถี่เกินไป กรุณาลองใหม่ภายหลัง" }),
  }));
});

it("limits failures for the normalized account across different IPs", async () => {
  for (let i = 1; i <= 10; i++) {
    await expect(signIn(db, { email: ` ${email.toUpperCase()} `, password: wrongPassword }, `198.51.100.${i}`))
      .rejects.toMatchObject({ status: 401 });
    if (i === 5) {
      await expect(signIn(db, { email, password }, "203.0.113.1")).resolves.toEqual(expect.any(String));
    }
  }
  const blocked = signIn(db, { email, password }, "198.51.100.11").then(() => "signed in");
  await expect(blocked).rejects.toMatchObject({ status: 429 });
});

it("resets an expired IP window and removes expired buckets", async () => {
  const ip = "192.0.2.2";
  await expect(signIn(db, {}, "192.0.2.3")).rejects.toMatchObject({ status: 400 });
  for (let i = 0; i < 10; i++) {
    await expect(signIn(db, {}, ip)).rejects.toMatchObject({ status: 400 });
  }
  await expect(signIn(db, {}, ip)).rejects.toMatchObject({ status: 429 });
  // Move the database's expiry into the past without changing the process clock.
  await db.execute(sql`do $$ begin
    if to_regclass('public.rate_limit_buckets') is not null then
      update rate_limit_buckets set expires_at = now() - interval '1 second';
    end if;
  end $$`);
  await expect(signIn(db, {}, ip)).rejects.toMatchObject({ status: 400 });
  expect((await db.execute(sql`select key from rate_limit_buckets`)).rows).toHaveLength(1);
});

async function plotFixture() {
  const [farmer] = await db.insert(farmers).values({
    organizationId: orgA, provenance, code: randomBytes(8).toString("hex"), name: "Farmer",
  }).returning();
  return {
    organizationId: orgA, provenance, farmerId: farmer.id, code: "plot", district: "Nan", areaRai: "1",
    geometry: { type: "Polygon", coordinates: [[[100, 19], [101, 19], [101, 20], [100, 19]]] },
    minLng: "100", maxLng: "101", minLat: "19", maxLat: "20",
  } satisfies typeof plots.$inferInsert;
}

it("rejects a plot linked to a farmer from a different organization", async () => {
  const plot = await plotFixture();
  await expect(db.insert(plots).values({ ...plot, organizationId: orgB }))
    .rejects.toMatchObject({ cause: { code: "23503" } });
});

it("rejects a transaction linked to a plot from a different organization", async () => {
  const [plot] = await db.insert(plots).values(await plotFixture()).returning();
  const [supplier] = await db.insert(suppliers).values({
    organizationId: orgB, provenance, code: "collector", name: "Collector", type: "COLLECTOR",
  }).returning();
  const [season] = await db.insert(cropSeasons).values({
    organizationId: orgB, provenance, code: "season", name: "Season", startsOn: "2026-01-01", endsOn: "2026-12-31",
  }).returning();
  await expect(db.insert(transactions).values({
    organizationId: orgB, provenance, code: "purchase", type: "PURCHASE", documentHash: "test",
    weightKg: "1", supplierId: supplier.id, sourcePlotId: plot.id, seasonId: season.id,
    occurredAt: new Date("2026-06-01T00:00:00Z"),
  })).rejects.toMatchObject({ cause: { code: "23503" } });
});
