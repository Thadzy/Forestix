import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Role } from "../../shared/domain";
import { writeAudit } from "../audit/write";
import { hasRole, operatorRoles, requireWriteRole, type SessionUser } from "../auth/access";
import { transact, type Database, type Transaction } from "../db/client";
import { organizations } from "../db/schema";
import { RequestError } from "../http";

export type Reader = Database | Transaction;
export type Mutation = { actor: SessionUser; ip?: string; provenance?: "USER" | "SYNTHETIC" };
export const plotWriters = operatorRoles;
export const transactionWriters = operatorRoles;
export const detectionRoles = operatorRoles;

export async function lockOrganization(tx: Transaction, actor: SessionUser) {
  const [org] = await tx.select({ id: organizations.id }).from(organizations)
    .where(eq(organizations.id, actor.organizationId)).for("update");
  if (!org) throw new RequestError(404, "ไม่พบองค์กร");
}

export async function mutate<T>(db: Database, ctx: Mutation, roles: readonly Role[], run: (tx: Transaction) => Promise<T>) {
  requireWriteRole(ctx.actor, roles);
  return transact(db, async (tx) => {
    // One order for plot, document, ledger and case changes, including concurrent imports.
    await lockOrganization(tx, ctx.actor);
    return run(tx);
  });
}

export async function audit(tx: Transaction, ctx: Mutation, action: string, entity: string, entityId: string, after: unknown, before?: unknown) {
  const asJson = (value: unknown) => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  await writeAudit(tx, {
    action, entity, entityId, after: asJson(after), before: asJson(before), ip: ctx.ip,
    organizationId: ctx.actor.organizationId, actorId: ctx.actor.id, actorRoles: ctx.actor.roles,
    provenance: ctx.provenance ?? "USER",
  });
}

export const ownedBy = ({ actor, provenance }: Mutation) => ({
  organizationId: actor.organizationId, createdBy: actor.id, provenance: provenance ?? "USER",
} as const);

export const permitsSupplierWrite = (actor: SessionUser) => hasRole(actor, operatorRoles);

export const uuidQuery = z.object({ seasonId: z.uuid().optional() });
export const pageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
  q: z.string().trim().max(150).optional(),
});
export function page<T>(rows: T[], { limit, offset }: z.output<typeof pageQuery>) {
  return { items: rows.slice(offset, offset + limit), total: rows.length, limit, offset };
}
export const grams = (kg: string | number) => Math.round(Number(kg) * 1_000);
export const kg = (value: number) => value / 1_000;
export const weightSql = (value: number) => kg(value).toFixed(3);
const bangkokDay = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Asia/Bangkok" });
export const bangkokDate = (date: Date) => bangkokDay.format(date);
export const missing = (message = "ไม่พบข้อมูล") => new RequestError(404, message);
export const conflict = (message: string) => new RequestError(409, message);
export const invalid = (message: string) => new RequestError(422, message);
