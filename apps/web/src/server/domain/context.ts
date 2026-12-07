import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Role } from "../../shared/domain";
import { writeAudit } from "../audit/write";
import { orgScope, requireRole, type SessionUser } from "../auth/access";
import { transact, type Database, type Transaction } from "../db/client";
import { organizations, suppliers } from "../db/schema";
import { RequestError } from "../http";

export type Reader = Database | Transaction;
export type Mutation = { actor: SessionUser; ip?: string; provenance?: "USER" | "SYNTHETIC" };
export const plotWriters = ["ADMIN", "COMPLIANCE_OFFICER", "COLLECTOR"] as const;
export const transactionWriters = ["ADMIN", "COMPLIANCE_OFFICER", "FACTORY", "AGGREGATOR", "COLLECTOR"] as const;
export const detectionRoles = ["ADMIN", "COMPLIANCE_OFFICER", "REVIEWER"] as const;

export async function lockOrganization(tx: Transaction, actor: SessionUser) {
  const [org] = await tx.select({ id: organizations.id }).from(organizations)
    .where(eq(organizations.id, actor.organizationId)).for("update");
  if (!org) throw new RequestError(404, "ไม่พบองค์กร");
}

export async function mutate<T>(db: Database, ctx: Mutation, roles: readonly Role[], run: (tx: Transaction) => Promise<T>) {
  requireRole(ctx.actor, roles);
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

export async function supplierNetwork(db: Reader, actor: SessionUser): Promise<Set<string> | undefined> {
  if (actor.roles.some((role) => role !== "COLLECTOR" && role !== "AGGREGATOR")) return undefined;
  const ids = new Set<string>();
  if (!actor.supplierId) return ids;
  ids.add(actor.supplierId);
  if (actor.roles.includes("AGGREGATOR")) {
    const children = await db.select({ id: suppliers.id }).from(suppliers)
      .where(and(orgScope(suppliers.organizationId, actor), eq(suppliers.parentSupplierId, actor.supplierId)));
    children.forEach(({ id }) => ids.add(id));
  }
  return ids;
}

export function permitsSupplierWrite(actor: SessionUser, supplierId: string, type?: string) {
  return actor.roles.some((role) => {
    if (role === "ADMIN" || role === "COMPLIANCE_OFFICER") return true;
    if (actor.supplierId !== supplierId) return false;
    if (role === "FACTORY") return type === undefined || type === "INTAKE";
    return role === "AGGREGATOR" || role === "COLLECTOR";
  });
}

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
export const missing = (message = "ไม่พบข้อมูล") => new RequestError(404, message);
export const conflict = (message: string) => new RequestError(409, message);
export const invalid = (message: string) => new RequestError(422, message);
export const visiblePlot = (farmerSupplierId: string | null | undefined, network?: Set<string>) =>
  !network || !!farmerSupplierId && network.has(farmerSupplierId);
