import { and, eq } from "drizzle-orm";
import type { Transaction } from "../db/client";
import { stockLedger } from "../db/schema";
import { orgScope } from "../auth/access";
import { grams, kg, invalid, weightSql, type Mutation } from "../domain/context";
import type { RegistryPlot, TxnRow } from "../domain/data";
import { appendMovement } from "../ledger/service";
import { lockQuota, updateQuota } from "../quota/service";

export async function consumeQuota(tx: Transaction, ctx: Mutation, plot: Pick<RegistryPlot, "id" | "areaRai" | "procurementEligibility">,
  seasonId: string, delta: number, acknowledge: boolean) {
  const locked = await lockQuota(tx, ctx, plot, seasonId);
  const next = locked.consumed + delta;
  if (delta > 0 && next > locked.cap) {
    const shortageKg = kg(next - locked.cap);
    if (locked.policy.block_over_quota) throw invalid(`นโยบายระงับรายการที่เกินโควตา ${shortageKg} kg`);
    if (!acknowledge) throw invalid(`กรุณารับทราบคำเตือนโควตา ${shortageKg} kg ก่อนบันทึก`);
  }
  return updateQuota(tx, ctx, locked, delta);
}

type Flow = { lotId: string; holderId: string; movement: "IN" | "OUT" };

export async function post(tx: Transaction, ctx: Mutation, row: TxnRow,
  plot: Pick<RegistryPlot, "id" | "areaRai" | "procurementEligibility"> | undefined,
  flows: Flow[], acknowledge: boolean) {
  const amount = grams(row.weightKg);
  if (row.type === "PURCHASE" && plot) await consumeQuota(tx, ctx, plot, row.seasonId, amount, acknowledge);
  for (const flow of flows) await appendMovement(tx, ctx, {
    ...flow, seasonId: row.seasonId, transactionId: row.id, quantityKg: row.weightKg, occurredAt: row.occurredAt,
  });
}

export async function postCorrection(tx: Transaction, ctx: Mutation, row: TxnRow, original: TxnRow,
  plot: Pick<RegistryPlot, "id" | "areaRai" | "procurementEligibility"> | undefined, delta: number, acknowledge: boolean) {
  if (original.type === "PURCHASE" && plot) await consumeQuota(tx, ctx, plot, row.seasonId, delta, acknowledge);
  const movements = await tx.select().from(stockLedger).where(and(
    orgScope(stockLedger.organizationId, ctx.actor), eq(stockLedger.transactionId, original.id),
  ));
  for (const flow of movements) {
    if (flow.movement !== "IN" && flow.movement !== "OUT") continue;
    const adjusted = row.type === "ADJUSTMENT";
    await appendMovement(tx, ctx, {
      lotId: flow.lotId, holderId: flow.holderId, seasonId: flow.seasonId, transactionId: row.id,
      movement: adjusted ? "ADJUSTMENT" : flow.movement === "IN" ? "OUT" : "IN",
      quantityKg: weightSql(adjusted && flow.movement === "OUT" ? -delta : adjusted ? delta : Math.abs(delta)),
      reason: row.reason, approverId: adjusted ? ctx.actor.id : null, occurredAt: row.occurredAt,
    });
  }
}
