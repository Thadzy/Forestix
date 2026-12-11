import { and, eq, sql } from "drizzle-orm";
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
  farmerId?: string | null;
  roles: Role[];
  sessionId: string;
};

export const staffRoles = ["ADMIN", "OFFICER", "MONITOR"] as const;
export const operatorRoles = ["ADMIN", "OFFICER"] as const;
export const analysisRoles = operatorRoles;
export const settingsRoles = ["ADMIN"] as const;

export const isFarmer = (user: Pick<SessionUser, "roles">) => user.roles.includes("FARMER");
export const homeFor = (user: Pick<SessionUser, "roles">) => isFarmer(user) ? "/farm" : "/";
export const hasRole = (user: SessionUser, allowed: readonly Role[]) => isFarmer(user)
  ? allowed.includes("FARMER") : user.roles.some((role) => allowed.includes(role));

export function requireDifferentConfirmer(user: SessionUser, decidedBy: string | null) {
  requireWriteRole(user, operatorRoles);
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

export const requireStaff = (user: SessionUser | null) => requireRole(user, staffRoles);

export function requireWriteRole(user: SessionUser | null, allowed: readonly Role[]) {
  return requireRole(requireStaff(user), allowed);
}

export function requireFarmer(user: SessionUser | null) {
  const actor = requireRole(user, ["FARMER"]);
  if (!actor.farmerId) throw new RequestError(403, "บัญชียังไม่เชื่อมกับข้อมูลเกษตรกร");
  return actor;
}

export const orgScope = (column: AnyPgColumn, user: SessionUser) => eq(column, user.organizationId);

export function plotScope(user: SessionUser) {
  const farmer = isFarmer(user) ? (user.farmerId ? eq(plots.farmerId, user.farmerId) : sql`false`) : undefined;
  return and(orgScope(plots.organizationId, user), farmer);
}

export async function accessiblePlot(db: Database | Transaction, user: SessionUser, plotId: string) {
  const [row] = await db.select({ plot: plots })
    .from(plots)
    .innerJoin(farmers, and(eq(plots.farmerId, farmers.id), orgScope(farmers.organizationId, user)))
    .where(and(eq(plots.id, plotId), plotScope(user)));
  return row?.plot;
}

export function canReadForestixRef(user: SessionUser) {
  return hasRole(user, operatorRoles);
}
