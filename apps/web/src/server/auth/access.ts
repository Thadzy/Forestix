import { and, eq } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { Role } from "../../shared/domain";
import type { Database, Transaction } from "../db/client";
import { farmers, plots } from "../db/schema";
import { RequestError } from "../http";

export type SessionUser = {
  id: string;
  organizationId: string;
  name: string;
  supplierId: string | null;
  roles: Role[];
  sessionId: string;
};

export const operatorRoles = ["ADMIN", "OFFICER"] as const;
export const analysisRoles = operatorRoles;
export const settingsRoles = ["ADMIN"] as const;

export const hasRole = (user: SessionUser, allowed: readonly Role[]) =>
  user.roles.some((role) => allowed.includes(role));

export function requireDifferentConfirmer(user: SessionUser, decidedBy: string | null) {
  requireRole(user, operatorRoles);
  if (!decidedBy || user.id === decidedBy) {
    throw new RequestError(403, "ต้องให้เจ้าหน้าที่อีกคนยืนยันรายการนี้");
  }
}

export function requireUser(user: SessionUser | null): SessionUser {
  if (!user) throw new RequestError(401, "กรุณาเข้าสู่ระบบ");
  return user;
}

export function requireRole(user: SessionUser | null, allowed: readonly Role[]): SessionUser {
  const actor = requireUser(user);
  if (!hasRole(actor, allowed)) {
    throw new RequestError(403, "คุณไม่มีสิทธิ์เข้าถึงหน้านี้");
  }
  return actor;
}

export const orgScope = (column: AnyPgColumn, user: SessionUser) => eq(column, user.organizationId);

export async function accessiblePlot(db: Database | Transaction, user: SessionUser, plotId: string) {
  const [row] = await db.select({ plot: plots })
    .from(plots)
    .innerJoin(farmers, and(eq(plots.farmerId, farmers.id), orgScope(farmers.organizationId, user)))
    .where(and(eq(plots.id, plotId), orgScope(plots.organizationId, user)));
  return row?.plot;
}

export function canReadForestixRef(user: SessionUser) {
  return hasRole(user, operatorRoles);
}
