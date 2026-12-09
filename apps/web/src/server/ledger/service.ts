import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { orgScope, requireDifferentConfirmer, type SessionUser } from "../auth/access";
import type { Database, Transaction } from "../db/client";
import { ledgerAdjustmentRequests, lots, stockLedger } from "../db/schema";
import {
  audit, bangkokDate, conflict, grams, invalid, missing, mutate, ownedBy, page, pageQuery, permitsSupplierWrite,
  transactionWriters, uuidQuery, weightSql, type Mutation, type Reader,
} from "../domain/context";
import { commerce, indexById, posted, registry, type LedgerRow } from "../domain/data";
import { procurement, riskPolicy } from "../domain/policy";
import { assessMassBalance } from "../risk/engine";
import { groupBy, largestShortfall, ledgerByLot, ledgerKey, massBalance } from "./balance";

export const balanceQuery = pageQuery.extend(uuidQuery.shape).extend({
  level: z.enum(["PLOT", "SUPPLIER", "LOT", "SEASON"]).default("LOT"),
  id: z.uuid().optional(),
  timeline: z.enum(["true", "false"]).default("false"),
});

export async function listBalances(db: Reader, actor: SessionUser, input: unknown) {
  const query = balanceQuery.parse(input);
  const [reg, data, policy, riskRules] = await Promise.all([
    registry(db, actor), commerce(db, actor, query.seasonId), procurement(db, actor), riskPolicy(db, actor),
  ]);
  if (query.seasonId && !reg.seasons.some((season) => season.id === query.seasonId)) throw missing("ไม่พบฤดูกาล");
  const entries = data.ledger;
  const allowedLots = data.lots;
  const plots = reg.plots;
  const txns = indexById(data.transactions);
  const plotEntries = query.level === "PLOT" ? data.transactions.flatMap((txn) => {
    const base = txns.get(txn.refTransactionId ?? txn.id);
    if (!posted(txn) || base?.type !== "PURCHASE" || !base.sourcePlotId) return [];
    const amount = grams(txn.weightKg);
    const movement = txn.type === "ADJUSTMENT" ? "ADJUSTMENT"
      : txn.type === "CANCELLATION" || txn.type === "RETURN" ? "OUT" : "IN";
    return [{
      ...txn, plotId: base.sourcePlotId, movement, quantityKg: weightSql(movement === "ADJUSTMENT" ? amount : Math.abs(amount)),
      approverId: txn.approvedBy, transactionId: txn.id,
    } satisfies Parameters<typeof massBalance>[0][number] & { plotId: string; seasonId: string }];
  }) : [];
  const plotGroups = groupBy(plotEntries, (row) => row.plotId + ":" + row.seasonId);
  const lotGroups = ledgerByLot({ ...data, ledger: entries });
  const supplierGroups = groupBy(entries, (row) => row.holderId + ":" + row.seasonId);
  const seasonGroups = groupBy(entries, (row) => row.seasonId);
  const seasons = reg.seasons.filter((season) => !query.seasonId || query.seasonId === season.id);
  const sources = {
    PLOT: () => plots.flatMap((plot) => seasons.map((season) => ({
      id: plot.id, code: plot.code, name: plot.code, seasonId: season.id, entries: plotGroups.get(plot.id + ":" + season.id) ?? [],
    }))),
    LOT: () => allowedLots.map((lot) => ({
      id: lot.id, code: lot.code, name: lot.code, seasonId: lot.seasonId,
      entries: lotGroups.get([lot.holderId, lot.id, lot.seasonId].join(":")) ?? [],
    })),
    SUPPLIER: () => reg.suppliers.flatMap((row) => seasons.map((season) => ({
      id: row.id, code: row.code, name: row.name, seasonId: season.id,
      entries: supplierGroups.get(row.id + ":" + season.id) ?? [],
    }))),
    SEASON: () => seasons.map((season) => ({
      id: season.id, code: season.code, name: season.name, seasonId: season.id, entries: seasonGroups.get(season.id) ?? [],
    })),
  };
  const rows = sources[query.level]()
    .filter((row) => !query.id || row.id === query.id)
    .filter((row) => !query.q || (row.name + row.code).toLowerCase().includes(query.q.toLowerCase()))
    .sort((a, b) => a.code.localeCompare(b.code) || a.seasonId.localeCompare(b.seasonId))
    .map(({ entries, ...row }) => {
      const { timeline, ...balance } = massBalance(entries, policy.mass_balance_tolerance);
      // Aggregates also surface shortages that can be hidden by stock held elsewhere.
      const violation = query.level === "SUPPLIER" || query.level === "SEASON"
        ? largestShortfall([...groupBy(entries as LedgerRow[], ledgerKey).values()]
          .flatMap((lotEntries) => massBalance(lotEntries, policy.mass_balance_tolerance).timeline))
        : largestShortfall(timeline);
      const varianceKg = Math.max(balance.varianceKg, violation?.varianceKg ?? 0);
      return {
        ...row, ...balance, varianceKg, status: varianceKg > 0 ? "VIOLATION" : "BALANCED",
        risk: query.level === "LOT" || query.level === "SUPPLIER" ? assessMassBalance(violation?.id, riskRules) : null,
        ...(query.timeline === "true" ? {
          timeline,
        } : {}),
      };
    });
  if (query.id && !rows.length) throw missing();
  return { ...page(rows, query), level: query.level, tolerance: policy.mass_balance_tolerance };
}

export async function appendMovement(tx: Transaction, ctx: Mutation,
  value: Omit<typeof stockLedger.$inferInsert, "organizationId" | "createdBy" | "provenance">) {
  const [entry] = await tx.insert(stockLedger).values({ ...ownedBy(ctx), ...value }).returning();
  await audit(tx, ctx, "APPEND_LEDGER_MOVEMENT", "stock_ledger", entry.id, entry);
  return entry;
}

const entrySchema = z.object({
  lotId: z.uuid(), movement: z.enum(["OPENING", "LOSS", "ADJUSTMENT"]),
  quantityKg: z.number().min(-999_999_999).max(999_999_999).refine((v) => Math.abs(v * 1000 - grams(v)) < 1e-4 && v !== 0),
  reason: z.string().trim().min(3).max(1000), occurredAt: z.iso.datetime({ offset: true }),
});

export function addLedgerEntry(db: Database, ctx: Mutation, input: unknown,
  refresh: (tx: Transaction, ctx: Mutation, seasonId: string) => Promise<unknown>) {
  const payload = entrySchema.parse(input);
  return mutate(db, ctx, transactionWriters, async (tx) => {
    const { actor } = ctx;
    const data = await commerce(tx, actor);
    const lot = data.lots.find(({ id }) => id === payload.lotId);
    if (!lot || !permitsSupplierWrite(actor)) throw missing("ไม่พบล็อต");
    if (payload.quantityKg < 0 && payload.movement !== "ADJUSTMENT") throw invalid("น้ำหนักต้องมากกว่าศูนย์");
    if (payload.movement === "OPENING") {
      const [prior] = await tx.select({ id: stockLedger.id }).from(stockLedger).where(and(
        orgScope(stockLedger.organizationId, actor), eq(stockLedger.lotId, lot.id), eq(stockLedger.movement, "OPENING"),
      )).limit(1);
      if (prior) throw invalid("ล็อตนี้มียอดเปิดแล้ว");
    }
    const season = (await registry(tx, actor)).seasons.find(({ id }) => id === lot.seasonId);
    const date = new Date(payload.occurredAt);
    const localDay = bangkokDate(date);
    if (!season || localDay < season.startsOn || localDay > season.endsOn) {
      throw invalid("วันที่เคลื่อนไหวอยู่นอกฤดูกาล");
    }
    if (payload.movement === "ADJUSTMENT") {
      const [request] = await tx.insert(ledgerAdjustmentRequests).values({
        ...ownedBy(ctx), lotId: lot.id, quantityKg: weightSql(grams(payload.quantityKg)), reason: payload.reason, occurredAt: date,
      }).returning();
      await audit(tx, ctx, "REQUEST_LEDGER_ADJUSTMENT", "ledger_adjustment_requests", request.id, request);
      return { ...request, status: "PENDING_APPROVAL" as const };
    }
    const entry = await appendMovement(tx, ctx, {
      holderId: lot.holderId, lotId: lot.id, seasonId: lot.seasonId, movement: payload.movement,
      quantityKg: weightSql(grams(payload.quantityKg)), reason: payload.reason, occurredAt: date,
      approverId: null,
    });
    await refresh(tx, ctx, lot.seasonId);
    return entry;
  });
}

export async function pendingLedgerAdjustments(db: Reader, actor: SessionUser, input: unknown) {
  const query = pageQuery.extend({ lotId: z.uuid().optional() }).parse(input);
  const rows = await db.select().from(ledgerAdjustmentRequests).where(and(
    orgScope(ledgerAdjustmentRequests.organizationId, actor), isNull(ledgerAdjustmentRequests.entryId),
    query.lotId ? eq(ledgerAdjustmentRequests.lotId, query.lotId) : undefined,
  )).orderBy(ledgerAdjustmentRequests.createdAt, ledgerAdjustmentRequests.id);
  return page(rows, query);
}

export function approveLedgerAdjustment(db: Database, ctx: Mutation, input: unknown,
  refresh: (tx: Transaction, ctx: Mutation, seasonId: string) => Promise<unknown>) {
  const payload = z.object({ adjustmentId: z.uuid(), reason: entrySchema.shape.reason }).parse(input);
  return mutate(db, ctx, transactionWriters, async (tx) => {
    const where = and(orgScope(ledgerAdjustmentRequests.organizationId, ctx.actor), eq(ledgerAdjustmentRequests.id, payload.adjustmentId));
    const [row] = await tx.select().from(ledgerAdjustmentRequests).where(where).for("update");
    if (!row) throw missing("ไม่พบรายการปรับยอด");
    if (row.entryId) throw conflict("รายการนี้ได้รับการยืนยันแล้ว");
    requireDifferentConfirmer(ctx.actor, row.createdBy);
    const [lot] = await tx.select().from(lots).where(and(orgScope(lots.organizationId, ctx.actor), eq(lots.id, row.lotId)));
    if (!lot) throw missing("ไม่พบล็อต");
    const entry = await appendMovement(tx, ctx, {
      holderId: lot.holderId, lotId: lot.id, seasonId: lot.seasonId, movement: "ADJUSTMENT",
      quantityKg: row.quantityKg, reason: row.reason, occurredAt: row.occurredAt, approverId: ctx.actor.id,
    });
    const [approved] = await tx.update(ledgerAdjustmentRequests)
      .set({ approvedBy: ctx.actor.id, entryId: entry.id, updatedAt: new Date() }).where(where).returning();
    await audit(tx, ctx, "APPROVE_LEDGER_ADJUSTMENT", "ledger_adjustment_requests", row.id, { ...approved, approvalReason: payload.reason }, row);
    await refresh(tx, ctx, lot.seasonId);
    return entry;
  });
}
