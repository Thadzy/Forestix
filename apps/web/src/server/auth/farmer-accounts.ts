import { randomBytes, randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { farmers, roles, sessions, userRoles, users } from "../db/schema";
import { audit, conflict, missing, mutate, ownedBy, type Mutation, type Reader } from "../domain/context";
import { RequestError } from "../http";
import { orgScope, requireRole, settingsRoles, type SessionUser } from "./access";

const createSchema = z.strictObject({ farmerId: z.uuid(), email: z.string().trim().toLowerCase().max(200).pipe(z.email()) });
const updateSchema = z.strictObject({ action: z.enum(["disable", "enable", "reset"]) });

/** 12 URL-safe characters, shown to the admin once and never stored or logged in plain text. */
const temporaryPassword = () => randomBytes(9).toString("base64url");

export async function listFarmerAccounts(db: Reader, user: SessionUser) {
  const actor = requireRole(user, settingsRoles);
  return db.select({
    farmerId: farmers.id, code: farmers.code, name: farmers.name,
    userId: users.id, email: users.email, active: users.active,
  }).from(farmers)
    .leftJoin(users, and(eq(users.farmerId, farmers.id), eq(users.organizationId, farmers.organizationId)))
    .where(orgScope(farmers.organizationId, actor)).orderBy(asc(farmers.code));
}

export function createFarmerAccount(db: Database, ctx: Mutation, input: unknown) {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) throw new RequestError(400, "เลือกเกษตรกรและกรอกอีเมลให้ถูกต้อง");
  const { farmerId, email } = parsed.data;
  return mutate(db, ctx, settingsRoles, async (tx) => {
    const [farmer] = await tx.select().from(farmers).where(and(eq(farmers.id, farmerId), orgScope(farmers.organizationId, ctx.actor)));
    if (!farmer) throw missing("ไม่พบเกษตรกร");
    const [linked] = await tx.select({ id: users.id }).from(users)
      .where(and(eq(users.farmerId, farmerId), orgScope(users.organizationId, ctx.actor)));
    if (linked) throw conflict("เกษตรกรรายนี้มีบัญชีแล้ว");
    const [taken] = await tx.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${email}`);
    if (taken) throw conflict("อีเมลนี้ถูกใช้แล้ว");
    const password = temporaryPassword();
    const id = randomUUID();
    await tx.insert(users).values({
      ...ownedBy(ctx), id, farmerId, email, name: farmer.name, passwordHash: await hash(password, 12),
    });
    await tx.insert(roles).values({ code: "FARMER", provenance: ctx.provenance ?? "USER" }).onConflictDoNothing();
    await tx.insert(userRoles).values({ ...ownedBy(ctx), userId: id, role: "FARMER" });
    await audit(tx, ctx, "CREATE_FARMER_ACCOUNT", "users", id, { farmerId, email, role: "FARMER" });
    return { userId: id, email, temporaryPassword: password };
  });
}

export function updateFarmerAccount(db: Database, ctx: Mutation, userId: string, input: unknown) {
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) throw new RequestError(400, "คำสั่งไม่ถูกต้อง");
  const { action } = parsed.data;
  return mutate(db, ctx, settingsRoles, async (tx) => {
    const scope = and(eq(users.id, z.uuid().parse(userId)), orgScope(users.organizationId, ctx.actor));
    const [account] = await tx.select({ id: users.id, active: users.active, farmerId: users.farmerId })
      .from(users).where(scope).for("update");
    if (!account?.farmerId) throw missing("ไม่พบบัญชีเกษตรกร");
    const now = new Date();
    const revoke = () => tx.update(sessions).set({ revokedAt: now, updatedAt: now })
      .where(and(eq(sessions.userId, account.id), orgScope(sessions.organizationId, ctx.actor), isNull(sessions.revokedAt)));
    if (action === "reset") {
      const password = temporaryPassword();
      await tx.update(users).set({ passwordHash: await hash(password, 12), updatedAt: now }).where(scope);
      await revoke();
      await audit(tx, ctx, "RESET_FARMER_PASSWORD", "users", account.id, { farmerId: account.farmerId });
      return { userId: account.id, active: account.active, temporaryPassword: password };
    }
    const active = action === "enable";
    await tx.update(users).set({ active, updatedAt: now }).where(scope);
    if (!active) await revoke();
    await audit(tx, ctx, active ? "ENABLE_FARMER_ACCOUNT" : "DISABLE_FARMER_ACCOUNT", "users", account.id,
      { active, farmerId: account.farmerId }, { active: account.active });
    return { userId: account.id, active };
  });
}
