import { createHash } from "node:crypto";
import { and, desc, eq, isNull, ne } from "drizzle-orm";
import { unzipSync } from "fflate";
import { z } from "zod";
import { forestixColumns, uploadLimit, type ImportRow } from "@/shared/operations";
import { orgScope, operatorRoles } from "../auth/access";
import { refreshDetection } from "../anomaly/service";
import type { Database } from "../db/client";
import { evidenceFiles, importJobs, mlAnalysisResults, plotVersions, plots } from "../db/schema";
import { audit, invalid, mutate, ownedBy, type Mutation, type Reader } from "../domain/context";
import { csvRows } from "../domain/ops-csv";
import { sanitizeEvidence } from "../evidence/sanitize";
import { cutoff, offlineVersion, predictionSchema, type importErrorCodes, type Prediction } from "./contracts";
import { resultValues } from "./result";

const modeSchema = z.enum(["preview", "commit"]);
const fileSchema = z.file().min(1).max(uploadLimit);
const filename = z.string().trim().min(1).max(255);
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const modelVersion = "offline-upload";
const basename = (name: string) => name.split(/[\\/]/).at(-1) ?? "";

async function readEvidence(file?: File) {
  const evidence = new Map<string, string>();
  if (!file) return evidence;
  const add = (name: string, raw: string) => {
    const key = basename(name);
    if (!key || evidence.has(key)) throw invalid("ชื่อ SVG ซ้ำในไฟล์หลักฐาน");
    try { evidence.set(key, sanitizeEvidence(raw)); }
    catch { throw invalid("หลักฐาน SVG ใช้งานไม่ได้: " + key); }
  };
  if (/\.svg$/i.test(file.name)) add(file.name, await file.text());
  else if (/\.zip$/i.test(file.name)) {
    let expanded = 0;
    let tooLarge = false;
    let files: ReturnType<typeof unzipSync>;
    try {
      files = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter(entry) {
        if (!/\.svg$/i.test(entry.name)) return false;
        expanded += entry.originalSize;
        if (expanded > uploadLimit) { tooLarge = true; return false; }
        return true;
      } });
    } catch { throw invalid("เปิดไฟล์ ZIP หลักฐานไม่ได้"); }
    if (tooLarge) throw invalid("หลักฐาน SVG เมื่อแตก ZIP ต้องไม่เกิน 4 MB");
    if (!Object.keys(files).length) throw invalid("ไม่พบ SVG ในไฟล์ ZIP");
    const decoder = new TextDecoder();
    for (const [name, bytes] of Object.entries(files)) add(name, decoder.decode(bytes));
  } else throw invalid("เลือกไฟล์หลักฐาน SVG หรือ ZIP");
  return evidence;
}

function predictionRows(name: string, content: string) {
  if (/\.json$/i.test(name)) {
    let data: unknown;
    try { data = JSON.parse(content.replace(/^\uFEFF/, "")); } catch { throw invalid("อ่านไฟล์ predictions.json ไม่ได้"); }
    return z.array(z.unknown()).min(1).max(20_000).parse(data).map((value, i) => ({ row: i + 1, value, error: undefined }));
  }
  if (!/\.csv$/i.test(name)) throw invalid("เลือก predictions.json หรือ predictions.csv");
  const numeric = new Set(["area_rai", "pure_pixels", "mod_a_conf", "mod_a_prob_forest", "dndvi", "dnbr", "dvh", "max_yield_quota_kg"]);
  const booleans = new Set(["is_small_plot", "persistence_passed"]);
  return csvRows(content, forestixColumns).map(({ row, fields, error }) => ({
    row, error, value: Object.fromEntries(Object.entries(fields ?? {}).map(([key, text]) => [
      key, !text ? null : numeric.has(key) ? Number(text) : booleans.has(key)
        ? ({ true: true, false: false }[text.toLowerCase()] ?? text) : text,
    ])),
  }));
}

export async function importForestix(db: Database, ctx: Mutation, data: FormData) {
  const mode = modeSchema.parse(data.get("mode"));
  const file = fileSchema.parse(data.get("predictions"));
  const name = filename.parse(file.name);
  const attachment = data.has("evidence") ? fileSchema.parse(data.get("evidence")) : undefined;
  const rows = predictionRows(name, await file.text());
  const evidence = await readEvidence(attachment);
  async function plan(reader: Reader) {
    const reg = await reader.select({ id: plots.id, code: plots.code, ref: plots.forestixRef })
      .from(plots).where(orgScope(plots.organizationId, ctx.actor));
    const seen = new Set<string>();
    const preview = rows.map(({ row, value, error }): ImportRow & {
      errorCode?: (typeof importErrorCodes)[number]; prediction?: Prediction; plotId?: string; svg?: string;
    } => {
      if (error) return { row, error, errorCode: "INVALID_CSV_ROW" };
      const parsed = predictionSchema.safeParse(value);
      if (!parsed.success) return { row, errorCode: "INVALID_PREDICTION",
        error: parsed.error.issues.map((issue) => issue.path.join(".") || "ผลวิเคราะห์").join(", ") + " ไม่ตรงกับ Forestix schema" };
      const prediction = parsed.data;
      const matches = reg.filter((p) => p.ref === prediction.plot_id || p.code === prediction.plot_id);
      if (matches.length !== 1 || seen.has(matches[0].id)) {
        return { row, error: `Plot ID ${prediction.plot_id} ไม่พบหรือซ้ำ`, errorCode: "PLOT_ID_UNMATCHED_OR_DUPLICATE" };
      }
      seen.add(matches[0].id);
      const svg = prediction.evidence_svg ? evidence.get(basename(prediction.evidence_svg)) : undefined;
      return { row, code: matches[0].code, label: prediction.model_status ?? "ข้อมูลไม่พอ", prediction, plotId: matches[0].id, svg,
        ...(attachment && prediction.evidence_svg && !svg ? { warnings: [{ code: "SVG_MISSING", message: "ไม่พบ SVG ที่อ้างอิงในไฟล์แนบ" }] } : {}) };
    });
    const errors = preview.filter((row) => row.error).map(({ row, error }) => ({ row, error }));
    return { preview, result: { total: rows.length, valid: rows.length - errors.length, invalid: errors.length, errors,
      warned: preview.filter((row) => row.warnings?.length).length } };
  }
  if (mode === "preview") {
    const { preview, result } = await plan(db);
    return { ...result, preview: preview.slice(0, 50).map(({ row, code, label, error, warnings }) => ({ row, code, label, error, warnings })) };
  }
  return mutate(db, ctx, operatorRoles, async (tx) => {
    const { preview, result } = await plan(tx);
    let inserted = 0;
    for (const entry of preview) {
      if (!entry.plotId || !entry.prediction) continue;
      let evidenceId: string | undefined;
      if (entry.svg) {
        const sourceFile = "upload/" + digest(entry.svg);
        const [saved] = await tx.insert(evidenceFiles).values({
          ...ownedBy(ctx), plotId: entry.plotId, svg: entry.svg, filename: basename(entry.prediction.evidence_svg!),
          sourceFile, contentType: "image/svg+xml",
        }).onConflictDoNothing({ target: [evidenceFiles.plotId, evidenceFiles.sourceFile] }).returning();
        if (saved) await audit(tx, ctx, "IMPORT_FORESTIX_SVG", "evidence_files", saved.id, { plotId: saved.plotId, filename: saved.filename });
        const [prior] = saved ? [saved] : await tx.select({ id: evidenceFiles.id }).from(evidenceFiles).where(and(
          orgScope(evidenceFiles.organizationId, ctx.actor), eq(evidenceFiles.plotId, entry.plotId), eq(evidenceFiles.sourceFile, sourceFile)));
        evidenceId = prior?.id;
      }
      const [analysis] = await tx.insert(mlAnalysisResults).values({
        ...ownedBy(ctx), ...resultValues(entry.prediction, "OFFLINE"), plotId: entry.plotId,
        evidenceId, modelVersion, sourceFile: name,
      }).returning();
      await audit(tx, ctx, "MODEL_RESULT_APPENDED", "ml_analysis_results", analysis.id,
        { plotId: entry.plotId, modelStatus: analysis.modelStatus, adapterMode: "OFFLINE", sourceFile: name });
      inserted++;
    }
    const summary = { ...result, inserted, errors: preview.flatMap(({ row, errorCode }) => errorCode ? [{ row, code: errorCode }] : []) };
    const [job] = await tx.insert(importJobs).values({ ...ownedBy(ctx), kind: "FORESTIX_OFFLINE", state: "COMPLETED", sourceFile: name, summary }).returning();
    await audit(tx, ctx, "IMPORT_FORESTIX", "import_jobs", job.id, summary);
    if (inserted) await refreshDetection(tx, ctx);
    return { ...result, inserted, jobId: job.id };
  });
}

export async function uploadedPrediction(db: Reader, job: { plotId: string; organizationId: string; cutoffDate: string }) {
  if (job.cutoffDate !== cutoff) return;
  const [latest] = await db.select({ raw: mlAnalysisResults.raw, sourceFile: mlAnalysisResults.sourceFile,
    evidenceId: mlAnalysisResults.evidenceId, analyzedAt: mlAnalysisResults.analyzedAt, modelVersion: mlAnalysisResults.modelVersion })
    .from(mlAnalysisResults).where(and(eq(mlAnalysisResults.organizationId, job.organizationId), eq(mlAnalysisResults.plotId, job.plotId),
      eq(mlAnalysisResults.adapterMode, "OFFLINE"), ne(mlAnalysisResults.modelVersion, offlineVersion), isNull(mlAnalysisResults.jobId)))
    .orderBy(desc(mlAnalysisResults.analyzedAt), desc(mlAnalysisResults.id)).limit(1);
  if (!latest || latest.modelVersion !== modelVersion) return;
  const versions = await db.select({ attributes: plotVersions.attributes, createdAt: plotVersions.createdAt }).from(plotVersions)
    .where(and(eq(plotVersions.organizationId, job.organizationId), eq(plotVersions.plotId, job.plotId)));
  if (versions.some((v) => v.createdAt > latest.analyzedAt && (v.attributes as { geometryChanged?: boolean }).geometryChanged !== false)) return;
  const parsed = predictionSchema.safeParse(latest.raw);
  if (parsed.success) return { result: parsed.data, provenance: "USER" as const, sourceFile: latest.sourceFile, evidenceId: latest.evidenceId, modelVersion };
}
