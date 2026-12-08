import { createHash } from "node:crypto";
import { and, desc, eq, lte } from "drizzle-orm";
import type { PlotGeometry } from "../../shared/domain";
import type { Reader } from "../domain/context";
import { imageryCache } from "../db/schema";

export type CachedMonth = typeof imageryCache.$inferSelect;
export type MonthWrite = typeof imageryCache.$inferInsert;

export function cacheKey(geometry: PlotGeometry) {
  return createHash("sha256").update("sentinel-grid-v1:").update(JSON.stringify(geometry.coordinates)).digest("hex");
}

const scope = (plotId: string, geometryKey: string) =>
  and(eq(imageryCache.plotId, plotId), eq(imageryCache.geometryKey, geometryKey));

export async function cachedMonth(db: Reader, plotId: string, geometryKey: string, month: string, now: Date) {
  const [row] = await db.select().from(imageryCache).where(and(scope(plotId, geometryKey), eq(imageryCache.month, month)))
    .orderBy(desc(imageryCache.checkedAt), desc(imageryCache.id)).limit(1);
  return row && row.expiresAt > now ? row : undefined;
}

export async function cachedImage(db: Reader, plotId: string, geometryKey: string, imageId: string) {
  const [row] = await db.select({ png: imageryCache.png }).from(imageryCache)
    .where(and(scope(plotId, geometryKey), eq(imageryCache.id, imageId)));
  return row?.png ?? undefined;
}

export async function storeMonth(db: Reader, {
  id, plotId, month, geometryKey, sceneId, ...data
}: MonthWrite) {
  const [row] = await db.insert(imageryCache).values({ id, plotId, month, geometryKey, sceneId, ...data })
    .onConflictDoUpdate({
      target: [imageryCache.plotId, imageryCache.month, imageryCache.geometryKey, imageryCache.sceneId],
      set: data, setWhere: lte(imageryCache.checkedAt, data.checkedAt),
    }).returning();
  if (row) return row;
  const [current] = await db.select().from(imageryCache)
    .where(and(scope(plotId, geometryKey), eq(imageryCache.month, month), eq(imageryCache.sceneId, sceneId)));
  return current;
}
