import { z } from "zod";
import { type ImageryComparison, type ImageryMonth } from "../../shared/imagery";
import { accessiblePlot, analysisRoles, type SessionUser } from "../auth/access";
import { limit } from "../auth/rate-limit";
import type { Database } from "../db/client";
import { audit, missing, mutate, type Mutation } from "../domain/context";
import { procurement } from "../domain/policy";
import { plotBounds } from "../geo/geometry";
import { RequestError } from "../http";
import { cacheKey, cachedMonth, storeMonth, type CachedMonth, type MonthWrite } from "./cache";
import { compareNdvi, outlinePath, plotGrid, plotMask } from "./grid";
import { cropNdvi, cropRgb, latestCatalogMonthBefore, rankScenes, searchScenes } from "./planetary";
import { decodeNdvi } from "./review-evidence";

const month = z.string().regex(/^(201[5-9]|20[2-9]\d)-(0[1-9]|1[0-2])$/)
  .refine((value) => value <= new Date().toISOString().slice(0, 7));
const legacyThreshold = z.coerce.number().finite().min(0.01).max(2).optional();
export const imageryQuery = z.strictObject({ before: month.optional(), after: month.optional(), threshold: legacyThreshold });
export const imageryRefresh = z.strictObject({ before: month, after: month, threshold: legacyThreshold, seasonId: z.uuid().optional() });
type Query = z.output<typeof imageryQuery>;
type Plot = NonNullable<Awaited<ReturnType<typeof accessiblePlot>>>;

const hour = 60 * 60_000;
const inFlight = new Map<string, Promise<CachedMonth>>();
let activeUpstream = 0;

function shiftedMonth(value: string, offset: number) {
  const date = new Date(value + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export async function imageryPlot(db: Database, actor: SessionUser, id: string) {
  const plot = await accessiblePlot(db, actor, z.uuid().parse(id));
  if (!plot) throw missing("ไม่พบแปลง");
  return plot;
}

function encodeNdvi(ndvi: Float32Array) {
  const bytes = Buffer.alloc(ndvi.length * 4);
  ndvi.forEach((value, i) => bytes.writeFloatLE(value, i * 4));
  return bytes;
}

function publicMonth(row: CachedMonth): ImageryMonth {
  if (row.emptyReason) return { month: row.month, reason: row.emptyReason };
  return { month: row.month, imageId: row.id, date: row.capturedAt?.slice(0, 10), cloud: row.cloud ?? undefined };
}

export async function compareImagery(db: Database, plot: Plot, actor: SessionUser, query: Query, refresh?: Mutation): Promise<ImageryComparison> {
  const { ndvi_drop_threshold: threshold } = await procurement(db, actor);
  const timeout = AbortSignal.timeout(20_000);
  const grid = plotGrid(plot.geometry);
  const geometryKey = cacheKey(plot.geometry);
  const box = plotBounds(plot.geometry);
  const bbox = [box.minLng, box.minLat, box.maxLng, box.maxLat] as const;
  const inside = plotMask(grid, plot.geometry);
  const today = new Date().toISOString().slice(0, 7);

  async function fetchMonth(month: string): Promise<MonthWrite> {
    const checkedAt = new Date();
    const base = { plotId: plot.id, geometryKey, month, checkedAt };
    const empty = (emptyReason: NonNullable<MonthWrite["emptyReason"]>): MonthWrite => ({
      ...base, sceneId: "@none", expiresAt: new Date(+checkedAt + 6 * hour), emptyReason,
    });
    if (!inside.includes(1)) return empty("no_pixels");
    timeout.throwIfAborted();
    if (activeUpstream >= 6) throw new RequestError(429, "กำลังโหลดภาพหลายแปลง กรุณาลองอีกครั้ง");
    limit("imagery-upstream:all", 60);
    limit("imagery-upstream:" + actor.id, 12);
    activeUpstream++;
    try {
      const scenes = await searchScenes(bbox, month, timeout);
      if (!scenes.length) return empty("no_scene");
      const candidates = rankScenes(scenes);
      let sawCloud = !candidates.length;
      for (const scene of candidates) {
        const { values, scl } = await cropNdvi(grid, scene, timeout);
        if (!values.some((value, i) => inside[i] && Number.isFinite(value))) {
          sawCloud ||= scl.some((value, i) => inside[i] && (value === 3 || (value >= 8 && value <= 10)));
          continue;
        }
        const png = await cropRgb(grid, scene, timeout);
        return {
          ...base, sceneId: scene.id, capturedAt: scene.date, cloud: scene.cloud, png, ndvi: encodeNdvi(values),
          expiresAt: new Date(+checkedAt + (month >= shiftedMonth(today, -1) ? 6 : 24 * 30) * hour),
        };
      }
      return empty(sawCloud ? "cloud" : "no_data");
    } finally { activeUpstream--; }
  }

  async function getMonth(month: string): Promise<CachedMonth> {
    const cached = await cachedMonth(db, plot.id, geometryKey, month, new Date());
    if (cached) return cached;
    const key = plot.id + ":" + geometryKey + ":" + month;
    const existing = inFlight.get(key);
    if (existing) return existing;
    const pending = fetchMonth(month).then((row) => storeMonth(db, row)).finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
    return pending;
  }

  async function latestMonth() {
    const current = await getMonth(today);
    if (!current.emptyReason || current.emptyReason === "no_pixels") return current;
    let boundary = today;
    for (;;) {
      const previous = await latestCatalogMonthBefore(bbox, boundary, timeout);
      if (!previous || previous >= boundary) return current;
      const candidate = await getMonth(previous);
      if (!candidate.emptyReason) return candidate;
      boundary = previous;
    }
  }

  let before: CachedMonth, after: CachedMonth;
  try {
    if (refresh) {
      const { before: a, after: b } = imageryRefresh.parse(query);
      limit("imagery-refresh:" + actor.id, 4);
      const rows = a === b ? [await fetchMonth(a)] : await Promise.all([fetchMonth(a), fetchMonth(b)]);
      [before, after] = await mutate(db, refresh, analysisRoles, async (tx) => {
        const current = await accessiblePlot(tx, actor, plot.id);
        if (!current || cacheKey(current.geometry) !== geometryKey) {
          throw new RequestError(409, "ขอบแปลงถูกแก้ไข กรุณาโหลดหน้าแปลงใหม่");
        }
        const first = await storeMonth(tx, rows[0]);
        const second = rows[1] ? await storeMonth(tx, rows[1]) : first;
        await audit(tx, refresh, "REFRESH_PLOT_IMAGERY", "plots", plot.id, {
          before: first.month, after: second.month, scenes: [first.sceneId, second.sceneId],
        });
        return [first, second];
      });
    } else if (query.before && query.after) {
      [before, after] = await Promise.all([getMonth(query.before), getMonth(query.after)]);
    } else {
      after = query.after ? await getMonth(query.after) : await latestMonth();
      before = await getMonth(query.before ?? shiftedMonth(after.month, -12));
    }
  } catch (error) {
    if (error instanceof RequestError) throw error;
    if (timeout.aborted) throw new RequestError(504, "โหลดภาพดาวเทียมเกิน 20 วินาที กรุณาลองอีกครั้ง");
    throw new RequestError(503, "โหลดภาพดาวเทียมไม่สำเร็จ กรุณาลองอีกครั้ง");
  }

  return {
    threshold,
    before: publicMonth(before), after: publicMonth(after),
    grid: { width: grid.width, height: grid.height, outline: outlinePath(grid, plot.geometry) },
    change: before.ndvi && after.ndvi ? compareNdvi(grid, plot.geometry, decodeNdvi(before.ndvi), decodeNdvi(after.ndvi), threshold) : null,
  };
}
