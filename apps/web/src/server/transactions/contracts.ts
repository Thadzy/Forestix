import { createHash } from "node:crypto";
import { z } from "zod";
import { grams } from "../domain/context";
import { transactionStatus, transactionType } from "../db/schema";

export const nonzeroWeight = z.number().min(-9_999_999_999).max(9_999_999_999)
  .refine((value) => value !== 0 && Math.abs(value * 1000 - grams(value)) < 0.002, "ใช้น้ำหนักได้ถึง 3 ตำแหน่งทศนิยม");
export const reasonSchema = z.string().trim().min(3).max(1000);
export const optionalRef = z.string().trim().min(1).max(150).optional();
const optionalId = z.uuid().optional();
export const createSchema = z.object({
  type: z.enum(["PURCHASE", "TRANSFER", "INTAKE"]),
  seasonId: z.uuid(), supplierId: z.uuid(), counterpartyId: optionalId, sourcePlotId: optionalId,
  lotId: optionalId, targetLotId: optionalId, sourceLotId: optionalId, vehicleId: optionalId,
  occurredAt: z.iso.datetime({ offset: true }), weightKg: nonzeroWeight.refine((value) => grams(value) > 0),
  moisturePct: z.number().min(0).max(100).refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7).optional(),
  externalRef: optionalRef, documentNumber: optionalRef, acknowledgeWarnings: z.boolean().default(false),
});
export type CreateTransaction = z.output<typeof createSchema>;

export const remedies = ["CANCELLATION", "RETURN", "ADJUSTMENT"] as const;
export const remedySchema = z.object({
  kind: z.enum(remedies), reason: reasonSchema, weightKg: nonzeroWeight.optional(),
  externalRef: optionalRef, occurredAt: z.iso.datetime({ offset: true }).optional(),
  acknowledgeWarnings: z.boolean().default(false),
}).superRefine((payload, ctx) => {
  if (payload.kind === "CANCELLATION" ? payload.weightKg !== undefined
    : payload.weightKg === undefined || payload.kind === "RETURN" && payload.weightKg <= 0) {
    ctx.addIssue({ code: "custom", path: ["weightKg"], message: "น้ำหนักไม่ถูกต้องสำหรับประเภทรายการ" });
  }
});
export type Remedy = z.output<typeof remedySchema>;

export const normalizeRef = (value: string) => value.normalize("NFKC").trim().replace(/\s+/g, " ").toUpperCase();
export const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function documentHash(value: CreateTransaction) {
  const fields = value.documentNumber
    ? [value.type, value.supplierId, normalizeRef(value.documentNumber)]
    : [value.type, value.supplierId, value.counterpartyId ?? null, value.sourcePlotId ?? null,
      value.lotId ?? null, value.sourceLotId ?? null, value.targetLotId ?? null, grams(value.weightKg),
      value.moisturePct ?? null, new Date(value.occurredAt).toISOString()];
  return digest(fields);
}

export const txnQueryFields = {
  type: z.enum(transactionType.enumValues).optional(), status: z.enum([...transactionStatus.enumValues, "DUPLICATE"]).optional(),
  supplierId: optionalId, plotId: optionalId, lotId: optionalId, duplicate: z.enum(["true", "false"]).optional(),
  from: z.iso.date().optional(), to: z.iso.date().optional(),
};
