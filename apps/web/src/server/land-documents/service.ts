import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { landDocumentTypes } from "../../shared/land-documents";
import { uploadLimit } from "../../shared/operations";
import { accessiblePlot, isFarmer, operatorRoles, orgScope, plotScope, requireWriteRole, type SessionUser } from "../auth/access";
import type { Database } from "../db/client";
import { landDocuments, plots, users } from "../db/schema";
import { audit, conflict, missing, mutate, ownedBy, type Mutation, type Reader } from "../domain/context";
import { RequestError } from "../http";
import { visitPhoto } from "../review/photo";
import { syncPlotEligibility } from "./eligibility";

const inputSchema = z.object({
  plotId: z.uuid(), docType: z.enum(landDocumentTypes), docNumber: z.string().trim().min(1).max(120),
  file: z.instanceof(File),
});
const reviewSchema = z.strictObject({
  status: z.enum(["VERIFIED", "REJECTED"]), reviewNote: z.string().trim().max(2_000).optional(),
}).refine(({ status, reviewNote }) => status !== "REJECTED" || !!reviewNote);

const summary = {
  id: landDocuments.id, docType: landDocuments.docType, docNumber: landDocuments.docNumber, status: landDocuments.status,
};
const auditFields = {
  ...summary, plotId: landDocuments.plotId, filename: landDocuments.filename, contentType: landDocuments.contentType,
  byteSize: landDocuments.byteSize, createdBy: landDocuments.createdBy, createdAt: landDocuments.createdAt,
  reviewedBy: landDocuments.reviewedBy, reviewedAt: landDocuments.reviewedAt, reviewNote: landDocuments.reviewNote,
};
type LandDocument = typeof landDocuments.$inferSelect;
type DocumentRow = Pick<LandDocument, keyof typeof summary> &
  Partial<Pick<LandDocument, "createdAt" | "reviewNote"> & { createdByName: string }>;

async function documentFile(file: File) {
  if (file.size > uploadLimit) throw new RequestError(413, "ไฟล์ต้องมีขนาดไม่เกิน 4 MB");
  const filename = file.name.replace(/[\p{Cc}\/\\]/gu, "_").trim().slice(0, 180);
  if (!filename) throw new RequestError(400, "กรุณาแนบไฟล์หลักฐาน");
  if (file.type !== "application/pdf") {
    const photo = await visitPhoto(file);
    if (!photo) throw new RequestError(400, "กรุณาแนบไฟล์หลักฐาน");
    return { ...photo, filename };
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
    throw new RequestError(415, "ไฟล์แนบไม่ใช่ PDF");
  }
  return { bytes, byteSize: bytes.length, contentType: file.type, filename };
}

export async function uploadLandDocument(db: Database, ctx: Mutation, input: unknown) {
  requireWriteRole(ctx.actor, operatorRoles);
  if (!(input instanceof FormData)) throw new RequestError(400, "กรุณาเลือกแปลงและแนบไฟล์หลักฐาน");
  const parsed = inputSchema.safeParse(Object.fromEntries(input));
  if (!parsed.success) throw new RequestError(400, "กรุณากรอกข้อมูลเอกสารและแนบไฟล์ให้ครบ");
  const { file, ...fields } = parsed.data;
  const validated = await documentFile(file);
  return mutate(db, ctx, operatorRoles, async (tx) => {
    if (!await accessiblePlot(tx, ctx.actor, fields.plotId)) throw missing("ไม่พบแปลง");
    const id = randomUUID();
    await tx.insert(landDocuments).values({ ...ownedBy(ctx), ...fields, ...validated, id });
    const [created] = await tx.select(auditFields).from(landDocuments)
      .where(and(eq(landDocuments.id, id), orgScope(landDocuments.organizationId, ctx.actor)));
    await audit(tx, ctx, "CREATE_LAND_DOCUMENT", "land_documents", id, created);
    return created;
  });
}

export function reviewLandDocument(db: Database, ctx: Mutation, id: string, input: unknown) {
  return mutate(db, ctx, operatorRoles, async (tx) => {
    const documentId = z.uuid().parse(id);
    const parsed = reviewSchema.safeParse(input);
    if (!parsed.success) throw new RequestError(400, "เลือกผลตรวจและระบุเหตุผลเมื่อไม่ผ่าน");
    const { status, reviewNote } = parsed.data;
    const scope = and(eq(landDocuments.id, documentId), orgScope(landDocuments.organizationId, ctx.actor));
    const [before] = await tx.select(auditFields).from(landDocuments).where(scope).for("update");
    if (!before) throw missing("ไม่พบเอกสารสิทธิ์");
    if (before.status !== "PENDING") throw conflict("เอกสารนี้มีผลตรวจแล้ว");
    const now = new Date();
    const result = {
      status, reviewNote: reviewNote || null, reviewedBy: ctx.actor.id, reviewedAt: now, updatedAt: now,
    };
    await tx.update(landDocuments).set(result).where(scope);
    const after = { ...before, ...result };
    await audit(tx, ctx, status === "VERIFIED" ? "VERIFY_LAND_DOCUMENT" : "REJECT_LAND_DOCUMENT",
      "land_documents", documentId, after, before);
    await syncPlotEligibility(tx, ctx, before.plotId, { landDocumentId: documentId, status });
    return after;
  });
}

const plotJoin = and(eq(landDocuments.plotId, plots.id), eq(landDocuments.organizationId, plots.organizationId));

export async function listLandDocuments(db: Reader, actor: SessionUser, plotId: string): Promise<DocumentRow[]> {
  const scope = and(eq(plots.id, plotId), plotScope(actor));
  const order = [desc(landDocuments.createdAt), desc(landDocuments.id)];
  if (isFarmer(actor)) {
    return db.select(summary).from(landDocuments).innerJoin(plots, plotJoin).where(scope).orderBy(...order);
  }
  return db.select({
    ...summary, createdAt: landDocuments.createdAt, createdByName: users.name, reviewNote: landDocuments.reviewNote,
  }).from(landDocuments).innerJoin(plots, plotJoin)
    .innerJoin(users, and(eq(users.id, landDocuments.createdBy), eq(users.organizationId, landDocuments.organizationId)))
    .where(scope).orderBy(...order);
}

export async function readLandDocumentFile(db: Reader, actor: SessionUser, id: string) {
  const [file] = await db.select({
    filename: landDocuments.filename, contentType: landDocuments.contentType, bytes: landDocuments.bytes,
  }).from(landDocuments).innerJoin(plots, plotJoin)
    .where(and(eq(landDocuments.id, z.uuid().parse(id)), plotScope(actor)));
  if (!file) throw missing("ไม่พบเอกสารสิทธิ์");
  return file;
}
