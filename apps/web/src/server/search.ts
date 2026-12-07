import { and, asc, eq, ilike, or } from "drizzle-orm";
import { z } from "zod";
import { accessiblePlot, canReadForestixRef, orgScope, plotScope, type SessionUser } from "./auth/access";
import type { Database } from "./db/client";
import { farmers, plots } from "./db/schema";

export async function searchRecords(db: Database, user: SessionUser, input: unknown) {
  const query = z.string().trim().min(1).max(80).parse(input);
  const pattern = "%" + query.replace(/[\\%_]/g, "\\$&") + "%";
  const visibility = await plotScope(db, user);
  const [matchedPlots, matchedFarmers] = await Promise.all([
    db.select({ id: plots.id, code: plots.code, name: farmers.name }).from(plots)
      .innerJoin(farmers, and(eq(plots.farmerId, farmers.id), orgScope(farmers.organizationId, user)))
      .where(and(orgScope(plots.organizationId, user), visibility, or(ilike(plots.code, pattern), ilike(farmers.name, pattern),
        canReadForestixRef(user) ? ilike(plots.forestixRef, pattern) : undefined)))
      .orderBy(asc(plots.code)).limit(6),
    db.select({ id: farmers.id, code: farmers.code, name: farmers.name }).from(farmers)
      .where(and(orgScope(farmers.organizationId, user), visibility, or(ilike(farmers.code, pattern), ilike(farmers.name, pattern))))
      .orderBy(asc(farmers.code)).limit(6),
  ]);
  return {
    plots: matchedPlots,
    farmers: matchedFarmers,
  };
}

export async function selectedRecord(db: Database, user: SessionUser, slug: string, rawId: unknown) {
  const parsed = z.uuid().safeParse(rawId);
  if (!parsed.success) return null;
  const id = parsed.data;
  if (slug === "plots") {
    const plot = await accessiblePlot(db, user, id);
    return plot ? { code: plot.code, name: plot.district, provenance: plot.provenance } : null;
  }
  if (slug === "data") {
    const visibility = await plotScope(db, user);
    const [farmer] = await db.select({ code: farmers.code, name: farmers.name, provenance: farmers.provenance }).from(farmers)
      .where(and(eq(farmers.id, id), orgScope(farmers.organizationId, user), visibility));
    return farmer ?? null;
  }
  return null;
}
