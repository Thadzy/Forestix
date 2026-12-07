import type { Commerce, LedgerRow } from "../domain/data";
import { grams, kg } from "../domain/context";

export type Movement = LedgerRow["movement"];
type BalanceEntry = Pick<LedgerRow, "id" | "movement" | "quantityKg" | "occurredAt" | "createdAt" | "reason" | "approverId" | "transactionId">;
export type TimelineEntry = BalanceEntry & { runningKg: number; varianceKg: number; violation: boolean };

export function massBalance(entries: BalanceEntry[], tolerance: number) {
  let opening = 0, verifiedIn = 0, out = 0, losses = 0, adjustments = 0, available = 0, variance = 0;
  const entriesByTime = [...entries].sort((a, b) => +a.occurredAt - +b.occurredAt
    || Number(b.movement === "OPENING") - Number(a.movement === "OPENING")
    || +a.createdAt - +b.createdAt
    || Number(b.movement === "IN") - Number(a.movement === "IN") || a.id.localeCompare(b.id));
  const timeline = entriesByTime.map((entry): TimelineEntry => {
    const amount = grams(entry.quantityKg);
    let shortfall = 0;
    switch (entry.movement) {
      case "OPENING": opening += amount; available += amount; break;
      case "IN": verifiedIn += amount; available += amount; break;
      case "OUT":
        out += amount;
        shortfall = Math.max(0, amount - Math.max(0, available));
        if (shortfall <= Math.max(0, available) * tolerance) shortfall = 0;
        available -= amount;
        break;
      case "LOSS":
        if (entry.reason?.trim()) { losses += amount; available -= amount; }
        break;
      case "ADJUSTMENT":
        if (entry.reason?.trim() && entry.approverId) { adjustments += amount; available += amount; }
        break;
    }
    variance = Math.max(variance, shortfall);
    return { ...entry, runningKg: kg(available), varianceKg: kg(shortfall), violation: shortfall > 0 };
  });
  return {
    openingKg: kg(opening), verifiedInKg: kg(verifiedIn), outKg: kg(out), lossesKg: kg(losses),
    adjustmentsKg: kg(adjustments), availableKg: kg(available), varianceKg: kg(variance),
    status: variance > 0 ? "VIOLATION" as const : "BALANCED" as const,
    timeline,
  };
}

export const ledgerKey = (row: Pick<LedgerRow, "holderId" | "lotId" | "seasonId">) => [row.holderId, row.lotId, row.seasonId].join(":");

export function ledgerByLot(data: Commerce) {
  return groupBy(data.ledger, ledgerKey);
}

export function largestShortfall(timeline: TimelineEntry[]) {
  return timeline.reduce<TimelineEntry | undefined>((largest, row) =>
    row.violation && (!largest || row.varianceKg > largest.varianceKg) ? row : largest, undefined);
}

export function groupBy<T>(rows: readonly T[], keyOf: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}
