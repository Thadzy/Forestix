import { and, eq, exists, inArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { orgScope, type SessionUser } from "../auth/access";
import { plots, transactions } from "../db/schema";
import type { Reader } from "../domain/context";
import { commerce, registry, type TxnRow } from "../domain/data";
import type { procurement } from "../domain/policy";
import { detect, type GpsSignal } from "./detectors";

export async function detectTransactionChanges(db: Reader, actor: SessionUser, seasonId: string,
  changes: readonly TxnRow[], policy: Awaited<ReturnType<typeof procurement>>, gps: GpsSignal[]) {
  // Transfers with no transaction ID are matched from both ledger legs by the existing trace engine.
  const data = await commerce(db, actor, seasonId, false);
  const changedIds = new Set(changes.map(({ id }) => id));
  const changedHashes = new Set(changes.map(({ documentHash }) => documentHash));
  const plotIds = new Set(changes.flatMap(({ sourcePlotId }) => sourcePlotId ? [sourcePlotId] : []));
  const lotIds = new Set(changes.flatMap(({ lotId }) => lotId ? [lotId] : []));
  const neighbors = new Map<string, string[]>();
  for (const edge of data.edges) {
    const { parentLotId, childLotId, transactionId } = edge;
    if (transactionId && changedIds.has(transactionId)) {
      lotIds.add(parentLotId);
      lotIds.add(childLotId);
    }
    for (const [from, to] of [[parentLotId, childLotId], [childLotId, parentLotId]]) {
      const targets = neighbors.get(from);
      if (targets) targets.push(to);
      else neighbors.set(from, [to]);
    }
  }
  function includeConnectedLots(initial: Iterable<string>) {
    const pending = [...initial];
    const visited = new Set<string>();
    while (pending.length) {
      const lotId = pending.pop()!;
      if (visited.has(lotId)) continue;
      visited.add(lotId);
      lotIds.add(lotId);
      for (const neighbor of neighbors.get(lotId) ?? []) pending.push(neighbor);
    }
  }
  includeConnectedLots(lotIds);
  for (const row of data.transactions) {
    if (row.sourcePlotId && (changedHashes.has(row.documentHash) || row.lotId && lotIds.has(row.lotId))) {
      plotIds.add(row.sourcePlotId);
    }
  }
  // A plot assessment also needs findings from its other purchase lots in this season.
  includeConnectedLots(data.transactions.flatMap(({ sourcePlotId, lotId }) =>
    sourcePlotId && lotId && plotIds.has(sourcePlotId) ? [lotId] : []));
  const relevant = data.transactions.filter((row) => changedIds.has(row.id) || changedHashes.has(row.documentHash)
    || row.sourcePlotId && plotIds.has(row.sourcePlotId) || row.lotId && lotIds.has(row.lotId));
  const transactionIds = new Set(relevant.map(({ id }) => id));
  const hashes = [...new Set(relevant.map(({ documentHash }) => documentHash))];
  const [nearby, peers] = await Promise.all([
    overlappingCandidates(db, actor, [...plotIds]),
    hashes.length ? db.select().from(transactions).where(and(
      orgScope(transactions.organizationId, actor), inArray(transactions.documentHash, hashes),
    )) : [],
  ]);
  const vehicleIds = [...new Set(gps.filter((point) => transactionIds.has(point.transactionId)).map(({ vehicleId }) => vehicleId))];
  const reg = await registry(db, actor, { plotIds: nearby.map(({ id }) => id), seasonIds: [seasonId], vehicleIds });
  const matches = detect(reg, data, policy, gps, {
    plotIds, lotIds, transactionIds, duplicatePeers: peers.filter(({ id }) => !transactionIds.has(id)),
  });
  return { data, reg: { ...reg, plots: reg.plots.filter(({ id }) => plotIds.has(id)) }, matches };
}

function overlappingCandidates(db: Reader, actor: SessionUser, ids: string[]) {
  if (!ids.length) return [];
  const neighbor = alias(plots, "neighbor");
  return db.select({ id: neighbor.id }).from(neighbor).where(and(orgScope(neighbor.organizationId, actor), or(
    inArray(neighbor.id, ids),
    exists(db.select({ id: plots.id }).from(plots).where(and(
      eq(plots.organizationId, neighbor.organizationId), inArray(plots.id, ids),
      sql`${neighbor.minLng} <= ${plots.maxLng} + 0.00000002 and ${neighbor.maxLng} >= ${plots.minLng} - 0.00000002
        and ${neighbor.minLat} <= ${plots.maxLat} + 0.00000002 and ${neighbor.maxLat} >= ${plots.minLat} - 0.00000002`,
    ))),
  )));
}
