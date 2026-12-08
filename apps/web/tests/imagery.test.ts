import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrateDatabase } from "../../../database/migrate";
import type { PlotGeometry } from "../src/shared/domain";
import { hasReviewableChange } from "../src/shared/imagery";
import { createDatabase, type Connection } from "../src/server/db/client";
import { farmers, organizations, plots } from "../src/server/db/schema";
import { cacheKey, cachedImage, cachedMonth, storeMonth } from "../src/server/imagery/cache";
import { compareNdvi, ndviFromBands, type Grid } from "../src/server/imagery/grid";
import { rankScenes, type Scene } from "../src/server/imagery/planetary";

const geometry: PlotGeometry = {
  type: "Polygon",
  coordinates: [
    [[100, 19], [100.004, 19], [100.004, 19.004], [100, 19.004], [100, 19]],
    [[100.001, 19.001], [100.003, 19.001], [100.003, 19.003], [100.001, 19.003], [100.001, 19.001]],
  ],
};
const grid: Grid = { bbox: [100, 19, 100.004, 19.004], width: 4, height: 4 };
const scene = (id: string, cloud: number, date = "2025-12-05T00:00:00Z"): Scene => ({ id, cloud, date, baseline: 5 });

describe("monthly Sentinel imagery", () => {
  it("chooses the least-cloudy eligible scene and resolves cloud ties by latest acquisition", () => {
    const ranked = rankScenes([scene("cloudy", 91), scene("high", 30), scene("old", 1), scene("new", 1, "2025-12-12T00:00:00Z")]);
    expect(ranked.map(({ id }) => id)).toEqual(["new", "old", "high"]);
    expect(rankScenes([scene("cloudy", 91)])).toEqual([]);
  });

  it("applies the Sentinel 04.00 offset and masks cloudy, shadow and nodata pixels", () => {
    const bands = (values: number[]) => Uint16Array.from(values);
    const red = bands([2000, 2000, 2000, 0, 1000]);
    const nir = bands([4000, 4000, 4000, 4000, 1000]);
    const scl = bands([4, 8, 3, 5, 5]);
    const ndvi = ndviFromBands(red, nir, scl, bands([255, 255, 255, 255, 255]), 5);
    expect(ndvi[0]).toBeCloseTo(0.5);
    expect([...ndvi.slice(1)].every(Number.isNaN)).toBe(true);
  });

  it("compares shared pixels inside the polygon, excludes holes and reports whole-plot coverage", () => {
    const before = new Float32Array(16).fill(0.75);
    const after = new Float32Array(16).fill(0.75);
    after[0] = 0.5;
    after[1] = NaN;
    after[5] = 0; // Hole.
    const change = compareNdvi(grid, geometry, before, after, 0.25);
    expect(change).toEqual({
      path: "M0 0h1v1h-1Z", changed: 1, compared: 11, inside: 12,
      changedPercent: 100 / 12, coveragePercent: 11 * 100 / 12,
    });
    expect(hasReviewableChange(change)).toBe(true);
    const below = compareNdvi(grid, geometry, before, after, 0.3);
    expect(below.changed).toBe(0);
    expect(hasReviewableChange(below)).toBe(false);
    const unavailable = compareNdvi(grid, geometry, before, new Float32Array(16).fill(NaN), 0.2);
    expect(unavailable.changedPercent).toBeNull();
    expect(hasReviewableChange(unavailable)).toBe(false);
    expect(hasReviewableChange(null)).toBe(false);
  });
});

describe("imagery DB cache", () => {
  let connection: Connection;
  let plot: typeof plots.$inferSelect;
  const month = "2025-12";
  const now = new Date("2026-01-01T00:00:00Z");
  const expiry = new Date("2026-01-02T00:00:00Z");

  beforeAll(async () => {
    connection = createDatabase({ url: "", dataDir: "memory://" });
    await migrateDatabase(connection);
    const { db } = connection;
    const [org] = await db.insert(organizations).values({ slug: "imagery", name: "Imagery", provenance: "SYNTHETIC" }).returning();
    const owned = { organizationId: org.id, provenance: "SYNTHETIC" as const };
    const [farmer] = await db.insert(farmers).values({ ...owned, name: "Tester", code: "F1" }).returning();
    [plot] = await db.insert(plots).values({
      ...owned, farmerId: farmer.id, code: "P1", district: "Pua", areaRai: "1", geometry,
      minLng: "100", minLat: "19", maxLng: "100.004", maxLat: "19.004",
    }).returning();
  });

  afterAll(async () => { await connection?.close(); });

  it("upserts a scene, serves binary only for its plot/geometry, and expires monthly selection", async () => {
    const { db } = connection;
    const key = cacheKey(geometry);
    const payload = {
      plotId: plot.id, month, geometryKey: key, sceneId: "scene", capturedAt: now.toISOString(), cloud: 4.5,
      png: Buffer.from([137, 80, 78, 71]), ndvi: Buffer.from([0, 0, 0, 0]), checkedAt: now, expiresAt: expiry,
    };
    const first = await storeMonth(db, payload);
    const second = await storeMonth(db, { ...payload, cloud: 3.5 });
    expect(second.id).toBe(first.id);
    const cached = await cachedMonth(db, plot.id, key, month, now);
    expect(cached?.cloud).toBe(3.5);
    expect(cached?.ndvi).toEqual(payload.ndvi);
    expect(await cachedImage(db, plot.id, key, second.id)).toEqual(payload.png);
    expect(await cachedImage(db, plot.id, "edited", second.id)).toBeUndefined();
    expect(await cachedMonth(db, plot.id, key, month, expiry)).toBeUndefined();
    await storeMonth(db, { plotId: plot.id, month, geometryKey: key, sceneId: "@none", checkedAt: new Date(+now + 1), expiresAt: expiry, emptyReason: "cloud" });
    expect((await cachedMonth(db, plot.id, key, month, now))?.sceneId).toBe("@none");
  });
});
