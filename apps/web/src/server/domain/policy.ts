import { and, desc, eq, lte } from "drizzle-orm";
import { z } from "zod";
import { orgScope, type SessionUser } from "../auth/access";
import type { Transaction } from "../db/client";
import { systemSettings } from "../db/schema";
import { cutoff } from "../forestix/contracts";
import { audit, mutate, ownedBy, type Mutation, type Reader } from "./context";
import { settingsRoles } from "../auth/access";
import type { Database } from "../db/client";
import { defaultNdviDrop } from "../../shared/imagery";

export const procurementDefaults = {
  cutoff_date: cutoff, yield_cap_kg_per_rai: 900, block_over_quota: false,
  mass_balance_tolerance: 0.005, two_person_approval: true,
  ndvi_drop_threshold: defaultNdviDrop,
};
const yieldCap = z.number().positive().max(100_000);
const ndviThreshold = z.number().min(0.01).max(2);
const procurementSchema = z.object({
  cutoff_date: z.iso.date().default(cutoff),
  yield_cap_kg_per_rai: yieldCap.default(procurementDefaults.yield_cap_kg_per_rai),
  block_over_quota: z.boolean().default(false),
  mass_balance_tolerance: z.number().min(0).max(1).default(0.005),
  two_person_approval: z.boolean().default(true),
  ndvi_drop_threshold: ndviThreshold.default(defaultNdviDrop),
});

export const riskDefaults = {
  experimental: true,
  thresholds: { high: 60, medium: 25 },
  points: {
    ML_RED: 60, ML_AMBER: 25, OVERLAP_GT_20: 40, OVERLAP_5_20: 15, DUPLICATE_GEOMETRY: 50,
    QUOTA_OVER_100: 50, QUOTA_90_100: 15, SALES_ON_INELIGIBLE_PLOT: 40, SALES_ON_PENDING_PLOT: 10, DUPLICATE_TXN: 30,
    LINKED_LOT_ISSUE: 5, MASS_BALANCE_VIOLATION: 35, MISSING_TRACE: 20,
  },
};
const riskSchema = z.object({
  thresholds: z.object({
    medium: z.number().int().min(1), high: z.number().int().min(1),
  }).refine(({ high, medium }) => high > medium).default(riskDefaults.thresholds),
  points: z.partialRecord(z.enum(Object.keys(riskDefaults.points) as [RiskCode, ...RiskCode[]]), z.number().int().min(0).max(1000)).default({}),
});

export type RiskCode = keyof typeof riskDefaults.points;

async function setting(db: Reader, actor: SessionUser, key: string) {
  const [row] = await db.select().from(systemSettings).where(and(
    orgScope(systemSettings.organizationId, actor), eq(systemSettings.key, key),
    lte(systemSettings.effectiveAt, new Date()),
  )).orderBy(desc(systemSettings.version)).limit(1);
  return row;
}

export async function procurement(db: Reader, actor: SessionUser) {
  const row = await setting(db, actor, "procurement");
  return { id: row?.id, version: row?.version ?? 0, ...procurementSchema.parse(row?.value ?? {}) };
}

export async function ensureProcurement(tx: Transaction, ctx: Mutation) {
  const current = await procurement(tx, ctx.actor);
  if (current.id) return { ...current, id: current.id };
  const [last] = await tx.select({ version: systemSettings.version }).from(systemSettings)
    .where(and(orgScope(systemSettings.organizationId, ctx.actor), eq(systemSettings.key, "procurement")))
    .orderBy(desc(systemSettings.version)).limit(1);
  const version = last ? 0 : 1; // A baseline can coexist with future-dated first policies.
  const [row] = await tx.insert(systemSettings).values({
    ...ownedBy(ctx), key: "procurement", version, value: procurementDefaults,
    reason: "นโยบายตั้งต้น", effectiveAt: new Date(0),
  }).returning();
  await audit(tx, ctx, "CREATE_DEFAULT_POLICY", "system_settings", row.id, row);
  return { ...current, id: row.id, version: row.version };
}

export async function riskPolicy(db: Reader, actor: SessionUser) {
  const row = await setting(db, actor, "risk_rules");
  const rules = riskSchema.parse(row?.value ?? {});
  return { version: row?.version ?? 0, thresholds: rules.thresholds, points: { ...riskDefaults.points, ...rules.points } };
}

export async function policyHistory(db: Reader, actor: SessionUser) {
  const rows = await db.select().from(systemSettings)
    .where(and(orgScope(systemSettings.organizationId, actor), eq(systemSettings.key, "procurement")))
    .orderBy(desc(systemSettings.version));
  return rows.map((row) => ({ id: row.id, version: row.version, effectiveAt: row.effectiveAt,
    reason: row.reason, ...procurementSchema.parse(row.value) }));
}

const policyInput = z.strictObject({
  yieldCap, ndviThreshold, effectiveAt: z.iso.datetime({ offset: true }),
  reason: z.string().trim().min(3).max(1000),
});

export function createPolicy(db: Database, ctx: Mutation, input: unknown) {
  const body = policyInput.parse(input);
  return mutate(db, ctx, settingsRoles, async (tx) => {
    const { id, version, ...current } = await ensureProcurement(tx, ctx);
    const [latest] = await policyHistory(tx, ctx.actor);
    const [row] = await tx.insert(systemSettings).values({
      ...ownedBy(ctx), key: "procurement", version: Math.max(version, latest?.version ?? 0) + 1,
      effectiveAt: new Date(body.effectiveAt), reason: body.reason,
      value: { ...current, yield_cap_kg_per_rai: body.yieldCap, ndvi_drop_threshold: body.ndviThreshold },
    }).returning();
    await audit(tx, ctx, "CREATE_PROCUREMENT_POLICY", "system_settings", row.id, row, { id, version, value: current });
    return row;
  });
}
