import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createFarmerAccount, listFarmerAccounts, updateFarmerAccount } from "@/server/auth/farmer-accounts";
import { signIn, userFromToken } from "@/server/auth/sessions";
import { createDatabase } from "@/server/db/client";
import { auditLogs } from "@/server/db/schema";
import { migrateDatabase } from "../../../database/migrate";
import { seedDatabase, seedUuid } from "../../../database/seed";

const connection = createDatabase({ url: "", dataDir: "memory://" });
const db = connection.db;
const organizationId = seedUuid("organization");
const as = (role: "ADMIN" | "OFFICER", key: string) => ({ actor: {
  id: seedUuid(key), name: role, organizationId, supplierId: null, roles: [role], sessionId: seedUuid("accounts-test"),
} });
const admin = as("ADMIN", "user:ADMIN");
const officer = as("OFFICER", "user:officer1");
const email = "new.farmer@example.test";
let farmerId = "";
let userId = "";
let password = "";

beforeAll(async () => {
  await migrateDatabase(connection);
  await seedDatabase(db, randomBytes(18).toString("base64url"));
  farmerId = (await listFarmerAccounts(db, admin.actor)).find((row) => !row.userId)!.farmerId;
});
afterAll(() => connection.close());

it("only admins manage farmer accounts", async () => {
  await expect(createFarmerAccount(db, officer, { farmerId, email })).rejects.toMatchObject({ status: 403 });
  await expect(listFarmerAccounts(db, officer.actor)).rejects.toMatchObject({ status: 403 });
});

it("creates one account per farmer with a one-time password that signs in as that farmer", async () => {
  const created = await createFarmerAccount(db, admin, { farmerId, email: " New.Farmer@Example.test " });
  ({ userId, temporaryPassword: password } = created);
  expect(created.email).toBe(email);
  expect(password).toHaveLength(12);
  const token = await signIn(db, { email, password }, "203.0.113.10");
  expect(await userFromToken(token, db)).toMatchObject({ id: userId, farmerId, roles: ["FARMER"] });
  await expect(createFarmerAccount(db, admin, { farmerId, email: "other@example.test" })).rejects.toMatchObject({ status: 409 });
  const [log] = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, userId), eq(auditLogs.action, "CREATE_FARMER_ACCOUNT")));
  expect(JSON.stringify(log)).not.toContain(password);
});

it("disabling blocks login and revokes open sessions; enabling restores it", async () => {
  const token = await signIn(db, { email, password }, "203.0.113.11");
  await updateFarmerAccount(db, admin, userId, { action: "disable" });
  expect(await userFromToken(token, db)).toBeNull();
  await expect(signIn(db, { email, password }, "203.0.113.12")).rejects.toMatchObject({ status: 401 });
  await updateFarmerAccount(db, admin, userId, { action: "enable" });
  await expect(signIn(db, { email, password }, "203.0.113.13")).resolves.toEqual(expect.any(String));
});

it("reset issues a new password and the old one stops working", async () => {
  const token = await signIn(db, { email, password }, "203.0.113.14");
  const { temporaryPassword } = await updateFarmerAccount(db, admin, userId, { action: "reset" });
  expect(temporaryPassword).not.toBe(password);
  expect(await userFromToken(token, db)).toBeNull();
  await expect(signIn(db, { email, password }, "203.0.113.15")).rejects.toMatchObject({ status: 401 });
  await expect(signIn(db, { email, password: temporaryPassword }, "203.0.113.16")).resolves.toEqual(expect.any(String));
});

it("refuses to manage staff accounts through the farmer endpoint", async () => {
  await expect(updateFarmerAccount(db, admin, seedUuid("user:officer1"), { action: "disable" })).rejects.toMatchObject({ status: 404 });
});
