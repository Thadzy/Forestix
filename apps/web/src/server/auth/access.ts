import { and, eq, inArray, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { Role } from "../../shared/domain";
import type { Database, Transaction } from "../db/client";
import { farmers, plots, suppliers } from "../db/schema";
import { RequestError } from "../http";

export type SessionUser = {
  id: string;
  organizationId: string;
  name: string;
  supplierId: string | null;
  roles: Role[];
  sessionId: string;
};

export const analysisRoles = ["ADMIN", "COMPLIANCE_OFFICER", "REVIEWER"] as const;
export const settingsRoles = ["ADMIN", "COMPLIANCE_OFFICER"] as const;

export function requireUser(user: SessionUser | null): SessionUser {
  if (!user) throw new RequestError(401, "กรุณาเข้าสู่ระบบ");
  return user;
}

export function requireRole(user: SessionUser | null, allowed: readonly Role[]): SessionUser {
  const actor = requireUser(user);
  if (!actor.roles.some((role) => allowed.includes(role))) {
    throw new RequestError(403, "คุณไม่มีสิทธิ์เข้าถึงหน้านี้");
  }
  return actor;
}

export const orgScope = (column: AnyPgColumn, user: SessionUser) => eq(column, user.organizationId);

export async function plotScope(db: Database | Transaction, user: SessionUser) {
  if (user.roles.some((role) => !["COLLECTOR", "AGGREGATOR"].includes(role))) return undefined;
  if (!user.supplierId) return sql`false`;
  const children = user.roles.includes("AGGREGATOR") ? await db.select({ id: suppliers.id })
    .from(suppliers).where(and(orgScope(suppliers.organizationId, user), eq(suppliers.parentSupplierId, user.supplierId))) : [];
  return inArray(farmers.supplierId, [user.supplierId, ...children.map(({ id }) => id)]);
}

export async function accessiblePlot(db: Database | Transaction, user: SessionUser, plotId: string) {
  const visibility = await plotScope(db, user);
  const [row] = await db.select({ plot: plots })
    .from(plots)
    .innerJoin(farmers, and(eq(plots.farmerId, farmers.id), orgScope(farmers.organizationId, user)))
    .where(and(eq(plots.id, plotId), orgScope(plots.organizationId, user), visibility));
  return row?.plot;
}

export function canReadForestixRef(user: SessionUser) {
  return user.roles.includes("ADMIN") || user.roles.includes("COMPLIANCE_OFFICER");
}
