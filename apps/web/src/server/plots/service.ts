import { and, desc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import type { PlotGeometry } from "../../shared/domain";
import { refreshDetection } from "../anomaly/service";
import { canReadForestixRef, orgScope, requireRole, type SessionUser } from "../auth/access";
import type { Database, Transaction } from "../db/client";
import { cropSeasons, farmers, importJobs, mlAnalysisResults, plots, plotVersions, reviewDecisions } from "../db/schema";
import { audit, conflict, missing, mutate, ownedBy, page, pageQuery, plotWriters, type Mutation, type Reader } from "../domain/context";
import { registry, type Registry } from "../domain/data";
import { activeSeason } from "../domain/season";
import { outsideNanWarning, syntheticContactPhone } from "../../shared/monitoring";
import { districtPrefix, plotCodeAllocator, publicPlotCode } from "./codes";
import { areaRai, boundColumns, intersectsBounds, overlap, plotBounds, plotGeometry } from "../geo/geometry";
import { matchesPlotDistrict, outsideNanPilot } from "../geo/pilot";
import { lockQuota, updateQuota } from "../quota/service";
import { eligibility, finalStatus, modelStatus, provenance, riskAssessments, riskLevel } from "../db/schema";

const district = z.string().trim().min(1).max(100);
const reason = z.string().trim().min(3).max(1000);
const createSchema = z.object({ district, farmerId: z.uuid(), geometry: plotGeometry, reason,
  name: z.string().trim().min(1).max(150).optional(), seasonId: z.uuid().optional() });
const editSchema = z.object({
  geometry: plotGeometry.optional(), district: district.optional(), farmerId: z.uuid().optional(),
  reason, expectedVersion: z.number().int().min(1).optional(),
}).refine(({ geometry, district, farmerId }) => !!(geometry || district || farmerId));
type CreatePlot = z.output<typeof createSchema>;

function farmerFor(reg: Registry, id: string) {
  const farmer = reg.farmers.find((item) => item.id === id);
  if (!farmer) throw missing("ไม่พบเกษตรกร");
  return farmer;
}

export async function findOverlaps(db: Reader, actor: SessionUser, geometry: PlotGeometry, exclude?: string) {
  const limits = boundColumns(geometry);
  const [reg, candidates] = await Promise.all([
    registry(db, actor),
    db.select({ id: plots.id }).from(plots).where(and(orgScope(plots.organizationId, actor),
      gte(plots.maxLng, limits.minLng), lte(plots.minLng, limits.maxLng), gte(plots.maxLat, limits.minLat), lte(plots.minLat, limits.maxLat))),
  ]);
  const ids = new Set(candidates.map(({ id }) => id));
  return reg.plots.filter((plot) => ids.has(plot.id) && plot.id !== exclude)
    .flatMap((plot) => {
      const hit = overlap(geometry, plot.geometry);
      return hit ? [{ ...hit, plotId: plot.id, plotCode: plot.code }] : [];
    }).sort((a, b) => b.percentA - a.percentA);
}

export async function previewOverlap(db: Reader, actor: SessionUser, input: unknown) {
  const { geometry, plotId } = z.object({ geometry: plotGeometry, plotId: z.uuid().optional() }).parse(input);
  const overlaps = await findOverlaps(db, actor, geometry, plotId);
  return { areaRai: areaRai(geometry), outsideNan: outsideNanPilot(geometry), overlaps };
}

async function versionPlot(tx: Transaction, ctx: Mutation, plot: typeof plots.$inferSelect, version: number, note: string, changed: boolean,
  registration?: { name?: string; seasonId?: string }) {
  const [row] = await tx.insert(plotVersions).values({
    ...ownedBy(ctx), plotId: plot.id, geometry: plot.geometry, version, reason: note,
    changedBy: ctx.actor.id, createdAt: plot.updatedAt,
    attributes: { code: plot.code, district: plot.district, farmerId: plot.farmerId, areaRai: plot.areaRai, geometryChanged: changed, ...registration },
  }).returning();
  await audit(tx, ctx, "CREATE_PLOT_VERSION", "plot_versions", row.id, row);
}

function reserveCode(allocate: ReturnType<typeof plotCodeAllocator>, district: string, outsideNan: boolean) {
  const code = allocate(district, outsideNan);
  if (!code) throw conflict("รหัสแปลงในอำเภอนี้เต็มแล้ว");
  return code;
}

async function insertPlot(tx: Transaction, ctx: Mutation, row: CreatePlot, code: string) {
  const [plot] = await tx.insert(plots).values({
    ...ownedBy(ctx), code, district: row.district, farmerId: row.farmerId,
    geometry: row.geometry, areaRai: areaRai(row.geometry).toFixed(3), ...boundColumns(row.geometry),
  }).onConflictDoNothing({ target: [plots.organizationId, plots.code] }).returning();
  if (!plot) throw conflict("รหัสแปลงซ้ำ");
  await versionPlot(tx, ctx, plot, 1, row.reason, true, { name: row.name, seasonId: row.seasonId });
  await audit(tx, ctx, "CREATE_PLOT", "plots", plot.id, publicPlot(plot));
  return publicPlot(plot);
}

export function createPlot(db: Database, ctx: Mutation, input: unknown) {
  const row = createSchema.parse(input);
  return mutate(db, ctx, plotWriters, async (tx) => {
    const reg = await registry(tx, ctx.actor);
    farmerFor(reg, row.farmerId);
    if (row.seasonId && !reg.seasons.some(({ id }) => id === row.seasonId)) throw missing("ไม่พบฤดูกาล");
    const allocate = plotCodeAllocator(reg.plots.map((plot) => plot.code));
    const outsideNan = outsideNanPilot(row.geometry);
    const plot = await insertPlot(tx, ctx, row, reserveCode(allocate, row.district, outsideNan));
    const overlaps = await findOverlaps(tx, ctx.actor, row.geometry, plot.id);
    await refreshDetection(tx, ctx);
    return { plot, overlaps, outsideNan };
  });
}

export function updatePlot(db: Database, ctx: Mutation, id: unknown, input: unknown) {
  const plotId = z.uuid().parse(id);
  const row = editSchema.parse(input);
  return mutate(db, ctx, plotWriters, async (tx) => {
    const reg = await registry(tx, ctx.actor);
    const before = reg.plots.find((plot) => plot.id === plotId);
    if (!before) throw missing("ไม่พบแปลง");
    if (row.expectedVersion && row.expectedVersion !== before.version) throw conflict("แปลงถูกแก้ไขแล้ว กรุณาโหลดข้อมูลล่าสุด");
    if (row.farmerId) farmerFor(reg, row.farmerId);
    const geometry = row.geometry ?? before.geometry;
    const outsideNan = outsideNanPilot(geometry);
    const district = row.district ?? before.district;
    const code = before.code.startsWith(districtPrefix(district, outsideNan)) ? before.code
      : reserveCode(plotCodeAllocator(reg.plots.map((plot) => plot.code)), district, outsideNan);
    const changed = !!row.geometry && JSON.stringify(row.geometry) !== JSON.stringify(before.geometry);
    const [plot] = await tx.update(plots).set({
      code, district: row.district, farmerId: row.farmerId, geometry,
      ...boundColumns(geometry), areaRai: changed ? areaRai(geometry).toFixed(3) : before.areaRai, updatedAt: new Date(),
    }).where(and(orgScope(plots.organizationId, ctx.actor), eq(plots.id, plotId))).returning();
    await versionPlot(tx, ctx, plot, before.version + 1, row.reason, changed);
    if (changed) {
      const seasons = await tx.select({ id: cropSeasons.id }).from(cropSeasons).where(orgScope(cropSeasons.organizationId, ctx.actor));
      for (const season of seasons) await updateQuota(tx, ctx, await lockQuota(tx, ctx, plot, season.id), 0);
    }
    await audit(tx, ctx, "UPDATE_PLOT", "plots", plotId, publicPlot(plot), {
      code: before.code, district: before.district, farmerId: before.farmerId, areaRai: before.areaRai, geometry: before.geometry,
    });
    const overlaps = await findOverlaps(tx, ctx.actor, geometry, plotId);
    await refreshDetection(tx, ctx);
    return { plot: publicPlot(plot), overlaps, outsideNan, version: before.version + 1 };
  });
}

const importSchema = z.object({
  filename: z.string().trim().min(1).max(255), mode: z.enum(["preview", "commit"]),
  collection: z.object({ type: z.literal("FeatureCollection"), features: z.array(z.unknown()).min(1).max(20_000) }),
});
const featureSchema = z.object({
  type: z.literal("Feature"), geometry: z.unknown(),
  properties: z.object({ district, farmerId: z.uuid(), reason: reason.default("นำเข้า GeoJSON") }),
});

export async function importPlots(db: Database, ctx: Mutation, input: unknown) {
  const { mode, filename, collection } = importSchema.parse(input);
  requireRole(ctx.actor, plotWriters);
  const prepare = (reg: Registry) => {
    const allocate = plotCodeAllocator(reg.plots.map((row) => row.code));
    return collection.features.map((feature, index) => {
      try {
        const value = featureSchema.parse(feature);
        const row = createSchema.parse({ ...value.properties, geometry: value.geometry });
        farmerFor(reg, row.farmerId);
        const outsideNan = outsideNanPilot(row.geometry);
        return { index: index + 1, row, code: reserveCode(allocate, row.district, outsideNan), outsideNan };
      } catch (error) {
        return { index: index + 1, error: error instanceof z.ZodError ? error.issues.map((issue) => {
          if (issue.code === "custom") return issue.message;
          const field = issue.path[0] === "properties" ? issue.path[1] ?? "properties" : issue.path[0];
          if (field === "geometry" || field === "coordinates" || field === "type") return "ขอบเขตหรือพิกัด GeoJSON ไม่ถูกต้อง";
          if (field === "farmerId") return "ต้องระบุรหัสเกษตรกร (UUID)";
          if (field === "district") return "ต้องระบุอำเภอ";
          if (field === "reason") return "เหตุผลต้องมี 3–1,000 ตัวอักษร";
          return "ข้อมูล GeoJSON ไม่ครบ";
        }).filter((issue, i, all) => all.indexOf(issue) === i).join(" · ") : error instanceof Error ? error.message : "ข้อมูลไม่ถูกต้อง" };
      }
    });
  };
  function summary(rows: ReturnType<typeof prepare>) {
    const errors = rows.flatMap((entry) => entry.error ? [{ row: entry.index, error: entry.error }] : []);
    return { total: rows.length, valid: rows.length - errors.length, invalid: errors.length, errors, outsideNan: rows.filter((row) => row.outsideNan).length };
  }
  if (mode === "preview") {
    const parsed = prepare(await registry(db, ctx.actor));
    return { ...summary(parsed), preview: parsed.slice(0, 50).map((entry) => ({
      row: entry.index, code: entry.code, district: entry.row?.district, error: entry.error, warning: entry.outsideNan ? outsideNanWarning : undefined,
    })) };
  }
  return mutate(db, ctx, plotWriters, async (tx) => {
    const rows = prepare(await registry(tx, ctx.actor));
    const ids: string[] = [];
    for (const { row, code } of rows) if (row) ids.push((await insertPlot(tx, ctx, row, code)).id);
    const result = { ...summary(rows), inserted: ids.length, plotIds: ids };
    const [job] = await tx.insert(importJobs).values({
      ...ownedBy(ctx), kind: "PLOT_GEOJSON", state: "COMPLETED", sourceFile: filename, summary: result,
    }).returning();
    await audit(tx, ctx, "IMPORT_PLOTS", "import_jobs", job.id, result);
    if (ids.length) await refreshDetection(tx, ctx);
    return { jobId: job.id, ...result };
  });
}

const bbox = z.string().transform((text) => text.split(",").map((v) => v.trim() ? Number(v) : NaN)).pipe(
  z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90), z.number().min(-180).max(180), z.number().min(-90).max(90)])
    .refine(([west, south, east, north]) => west <= east && south <= north),
);
export const plotQuery = pageQuery.extend({
  id: z.uuid().optional(), seasonId: z.uuid().optional(), farmerId: z.uuid().optional(), district: district.optional(), bbox: bbox.optional(),
  modelStatus: z.enum([...modelStatus.enumValues, "NO_RESULT"]).optional(),
  eligibility: z.enum(eligibility.enumValues).optional(), finalStatus: z.enum(finalStatus.enumValues).optional(),
  provenance: z.enum(provenance.enumValues).optional(), riskLevel: z.enum(riskLevel.enumValues).optional(),
});

function publicPlot<T extends { forestixRef: string | null }>(row: T) {
  const { forestixRef, ...fields } = row;
  void forestixRef;
  return fields;
}

export async function listPlots(db: Reader, actor: SessionUser, input: unknown) {
  const query = plotQuery.parse(input);
  const seasonId = query.seasonId ?? (await activeSeason(db, actor, undefined))?.id;
  const [reg, risks] = await Promise.all([
    registry(db, actor),
    db.selectDistinctOn([riskAssessments.plotId], { plotId: riskAssessments.plotId, level: riskAssessments.level, score: riskAssessments.score, reasons: riskAssessments.reasons })
      .from(riskAssessments).where(and(orgScope(riskAssessments.organizationId, actor),
        seasonId ? eq(riskAssessments.seasonId, seasonId) : undefined))
      .orderBy(riskAssessments.plotId, desc(riskAssessments.analyzedAt), desc(riskAssessments.createdAt), desc(riskAssessments.id)),
  ]);
  if (query.seasonId && !reg.seasons.some((row) => row.id === query.seasonId)) throw missing("ไม่พบฤดูกาล");
  const riskByPlot = new Map(risks.map(({ reasons, ...row }) => {
    const topReason = reasons.reduce<(typeof reasons)[number] | undefined>(
      (top, reason) => !top || reason.points > top.points ? reason : top, undefined);
    return [row.plotId, { ...row, topReason: topReason?.message_th }];
  }));
  const rows = reg.plots.filter((row) => {
    const bounds = query.bbox;
    return (!query.id || row.id === query.id)
      && (!query.farmerId || row.farmerId === query.farmerId)
      && (!query.district || matchesPlotDistrict(row, query.district))
      && (!query.eligibility || row.procurementEligibility === query.eligibility)
      && (!query.finalStatus || row.finalVerifiedStatus === query.finalStatus)
      && (!query.provenance || row.provenance === query.provenance)
      && (!query.riskLevel || riskByPlot.get(row.id)?.level === query.riskLevel)
      && (!query.modelStatus || (row.model?.modelStatus ?? "NO_RESULT") === query.modelStatus)
      && (!bounds || intersectsBounds(plotBounds(row.geometry), {
        minLng: bounds[0], minLat: bounds[1], maxLng: bounds[2], maxLat: bounds[3],
      }))
      && (!query.q || [row.id, row.code, row.district, row.farmer?.name, row.farmer?.code, canReadForestixRef(actor) ? row.forestixRef : null]
        .join(" ").toLowerCase().includes(query.q.toLowerCase()));
  }).sort((a, b) => a.code.localeCompare(b.code)).map((row) => ({
    ...publicPlot(row), farmer: row.farmer ? { id: row.farmer.id, name: row.farmer.name, code: row.farmer.code } : null,
    modelStatus: row.model?.modelStatus ?? null, risk: riskByPlot.get(row.id) ?? null,
  }));
  if (query.id && !rows.length) throw missing("ไม่พบแปลง");
  return page(rows, query);
}

export async function plotDetail(db: Reader, actor: SessionUser, id: unknown, input: unknown = {}) {
  const plotId = z.uuid().parse(id);
  const { seasonId } = z.object({ seasonId: z.uuid().optional() }).parse(input);
  const plot = (await listPlots(db, actor, { id: plotId, seasonId })).items[0];

  const [versions, modelRows, decisions, overlaps, source, [contact]] = await Promise.all([
    db.select().from(plotVersions).where(and(orgScope(plotVersions.organizationId, actor), eq(plotVersions.plotId, plotId))).orderBy(desc(plotVersions.version)),
    db.select().from(mlAnalysisResults)
      .where(and(orgScope(mlAnalysisResults.organizationId, actor), eq(mlAnalysisResults.plotId, plotId))).orderBy(desc(mlAnalysisResults.analyzedAt)),
    db.select().from(reviewDecisions)
      .where(and(orgScope(reviewDecisions.organizationId, actor), eq(reviewDecisions.plotId, plotId))).orderBy(desc(reviewDecisions.createdAt)),
    findOverlaps(db, actor, plot.geometry, plotId),
    canReadForestixRef(actor) ? db.select({ forestixRef: plots.forestixRef }).from(plots)
      .where(and(orgScope(plots.organizationId, actor), eq(plots.id, plotId))) : [],
    db.select({ phone: farmers.phone, provenance: farmers.provenance }).from(farmers).where(and(
      orgScope(farmers.organizationId, actor), eq(farmers.id, plot.farmerId), eq(farmers.provenance, "SYNTHETIC"),
    )),
  ]);
  const history = versions.map((row) => {
    const attributes = row.attributes as Record<string, unknown>;
    return typeof attributes.code === "string" && !publicPlotCode.test(attributes.code)
      ? { ...row, attributes: { ...attributes, code: plot.code } } : row;
  });
  const models = modelRows.map(({ raw, sourceFile, ...row }) => {
    void raw;
    void sourceFile;
    return row;
  });
  return { plot, history, models, decisions, overlaps, outsideNan: outsideNanPilot(plot.geometry),
    syntheticPhone: syntheticContactPhone(contact), modelReference: source[0]?.forestixRef ?? null };
}
