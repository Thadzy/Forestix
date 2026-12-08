import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { hasReviewableChange } from "../../shared/imagery";
import type { Reader } from "../domain/context";
import { invalid } from "../domain/context";
import { imageryCache, type plots } from "../db/schema";
import { cacheKey } from "./cache";
import { compareNdvi, plotGrid } from "./grid";

export const imageryPair = z.strictObject({ beforeId: z.uuid(), afterId: z.uuid() });
const datedPair = imageryPair.extend({ beforeDate: z.iso.date(), afterDate: z.iso.date() });

export function savedImagery(evidence: unknown) {
  if (!Array.isArray(evidence)) return undefined;
  for (const entry of evidence) {
    if (entry?.kind !== "SENTINEL_2") continue;
    const parsed = datedPair.safeParse({ beforeId: entry.beforeId, afterId: entry.afterId,
      beforeDate: entry.beforeDate, afterDate: entry.afterDate });
    if (parsed.success) return parsed.data;
  }
}

export function decodeNdvi(ndvi: Buffer) {
  return Float32Array.from({ length: ndvi.byteLength / 4 }, (_, i) => ndvi.readFloatLE(i * 4));
}

export async function imageryEvidence(db: Reader, plot: typeof plots.$inferSelect, pair: z.infer<typeof imageryPair>, threshold?: number) {
  const rows = await db.select().from(imageryCache).where(and(eq(imageryCache.plotId, plot.id),
    eq(imageryCache.geometryKey, cacheKey(plot.geometry)), inArray(imageryCache.id, [pair.beforeId, pair.afterId])));
  const before = rows.find(({ id }) => id === pair.beforeId);
  const after = rows.find(({ id }) => id === pair.afterId);
  if (!before?.capturedAt || !after?.capturedAt || !before.ndvi || !after.ndvi || before.capturedAt > after.capturedAt) {
    throw invalid("ไม่พบคู่ภาพดาวเทียมของแปลงนี้");
  }
  if (threshold !== undefined && !hasReviewableChange(compareNdvi(plotGrid(plot.geometry), plot.geometry,
    decodeNdvi(before.ndvi), decodeNdvi(after.ndvi), threshold))) {
    throw invalid("คู่ภาพนี้ไม่พบการเปลี่ยนแปลงตามเกณฑ์ NDVI ปัจจุบัน");
  }
  return { ...pair, beforeDate: before.capturedAt.slice(0, 10), afterDate: after.capturedAt.slice(0, 10) };
}
