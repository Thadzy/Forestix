import { grams, kg } from "../domain/context";
import { indexById, posted, type Commerce, type TxnRow } from "../domain/data";
import { groupBy } from "../ledger/balance";
import { compareTransactionCodes } from "../transactions/codes";

type Blend = Map<string | null, number>;
export type LinkedTransfer = Commerce["edges"][number] & { txn?: TxnRow };
export const txnOrder = (a: TxnRow, b: TxnRow) => +a.occurredAt - +b.occurredAt
  || +a.createdAt - +b.createdAt || compareTransactionCodes(a.code, b.code) || a.id.localeCompare(b.id);

export function linkedTransfers(data: Commerce): LinkedTransfer[] {
  const txns = indexById(data.transactions);
  const lots = indexById(data.lots);
  const byTxn = groupBy(data.ledger.filter((row) => row.transactionId), (row) => row.transactionId!);
  const pairs = new Map<string, TxnRow[]>();
  for (const txn of data.transactions.filter((row) => row.type === "TRANSFER" || row.type === "INTAKE").sort(txnOrder)) {
    const moves = byTxn.get(txn.id) ?? [];
    const source = moves.find((row) => row.movement === "OUT");
    const target = moves.find((row) => row.movement === "IN");
    if (source && target) {
      const key = [source.lotId, target.lotId, grams(txn.weightKg)].join(":");
      pairs.set(key, [...(pairs.get(key) ?? []), txn]);
    }
  }
  const linked = new Set(data.edges.flatMap((edge) => edge.transactionId ? [edge.transactionId] : []));
  return [...data.edges].sort((a, b) => +a.createdAt - +b.createdAt || a.id.localeCompare(b.id)).map((edge) => {
    const key = [edge.parentLotId, edge.childLotId, grams(edge.quantityKg)].join(":");
    const txn = edge.transactionId ? txns.get(edge.transactionId) : pairs.get(key)?.find((row) => !linked.has(row.id));
    if (txn) linked.add(txn.id);
    return { ...edge, txn: lots.get(edge.parentLotId)?.seasonId === lots.get(edge.childLotId)?.seasonId ? txn : undefined };
  }).filter((edge) => lots.get(edge.parentLotId)?.seasonId === lots.get(edge.childLotId)?.seasonId);
}

export function netWeights(data: Commerce) {
  const corrections = groupBy(data.transactions.filter((row) => row.refTransactionId && posted(row)), (row) => row.refTransactionId!);
  return new Map(data.transactions.filter((row) => !row.refTransactionId).map((row) => {
    const sum = (corrections.get(row.id) ?? []).reduce((value, correction) => {
      const amount = grams(correction.weightKg);
      return value + (correction.type === "ADJUSTMENT" ? amount : -Math.abs(amount));
    }, grams(row.weightKg));
    return [row.id, posted(row) ? Math.max(0, sum) : 0];
  }));
}

function add(target: Blend, contributions: Blend) {
  for (const [plotId, amount] of contributions) target.set(plotId, (target.get(plotId) ?? 0) + amount);
}

function take(stock: Blend, quantity: number): Blend {
  const total = [...stock.values()].reduce((a, b) => a + b, 0);
  const fraction = total > 0 ? Math.min(1, quantity / total) : 0;
  const result: Blend = new Map();
  for (const [source, amount] of stock) {
    if (!amount) continue;
    const used = amount * fraction;
    result.set(source, used);
    stock.set(source, amount - used);
  }
  if (quantity > total) add(result, new Map([[null, quantity - total]]));
  return result;
}

type Event = {
  id: string; lotId: string; time: number; order: number; quantity: number;
  plotId?: string | null; childLotId?: string; transactionId?: string; code?: string;
};

export function traceBlend(data: Commerce) {
  const lotById = indexById(data.lots);
  const linked = linkedTransfers(data);
  const net = netWeights(data);
  const moved = new Set(linked.flatMap(({ txn }) => txn ? [txn.id] : []));
  const events: Event[] = [];
  for (const row of data.transactions) {
    if (!row.lotId || !lotById.has(row.lotId) || !net.get(row.id) || moved.has(row.id)) continue;
    const base = { id: row.id, code: row.code, transactionId: row.id, lotId: row.lotId, time: +row.occurredAt, quantity: net.get(row.id)! };
    if (row.type === "PURCHASE" || row.type === "INTAKE") events.push({
      ...base, order: 1, plotId: row.type === "PURCHASE" ? row.sourcePlotId : null,
    });
    else if (row.type === "TRANSFER") events.push({ ...base, order: 2 });
  }
  for (const edge of linked) {
    const quantity = edge.txn ? net.get(edge.txn.id) ?? 0 : grams(edge.quantityKg);
    if (quantity > 0) events.push({
      id: edge.id, code: edge.txn?.code, lotId: edge.parentLotId, childLotId: edge.childLotId,
      transactionId: edge.txn?.id, time: +(edge.txn?.occurredAt ?? edge.createdAt), order: 2, quantity,
    });
  }
  for (const entry of data.ledger) {
    if (entry.transactionId) continue;
    const base = { id: entry.id, lotId: entry.lotId, time: +entry.occurredAt, quantity: grams(entry.quantityKg) };
    if (entry.movement === "OPENING" || entry.movement === "ADJUSTMENT" && entry.approverId && entry.reason && base.quantity > 0) {
      events.push({ ...base, order: 0, plotId: null });
    } else if (entry.movement === "LOSS" && entry.reason || entry.movement === "ADJUSTMENT" && entry.approverId && entry.reason) {
      events.push({ ...base, order: 3, quantity: Math.abs(base.quantity) });
    }
  }
  const stock = new Map(data.lots.map((lot) => [lot.id, new Map() as Blend]));
  const received = new Map(data.lots.map((lot) => [lot.id, new Map() as Blend]));
  const byTransaction = new Map<string, Blend>();
  const routeOrder = new Map<string, number>();
  const incoming = new Map<string, number>();
  const outgoing = groupBy(events.filter((event) => event.childLotId), (event) => event.lotId);
  for (const event of events) if (event.childLotId) incoming.set(event.childLotId, (incoming.get(event.childLotId) ?? 0) + 1);
  const ready = data.lots.filter((lot) => !incoming.has(lot.id)).map(({ id }) => id);
  while (ready.length) {
    const parent = ready.pop()!;
    for (const { childLotId } of outgoing.get(parent) ?? []) {
      const child = childLotId!;
      routeOrder.set(child, Math.max(routeOrder.get(child) ?? 0, (routeOrder.get(parent) ?? 0) + 1));
      const remaining = incoming.get(child)! - 1;
      incoming.set(child, remaining);
      if (!remaining) ready.push(child);
    }
  }
  for (const event of events.sort((a, b) => a.time - b.time || a.order - b.order
    || (routeOrder.get(a.lotId) ?? 0) - (routeOrder.get(b.lotId) ?? 0)
    || (a.code ?? a.id).localeCompare(b.code ?? b.id) || a.id.localeCompare(b.id))) {
    const source = stock.get(event.lotId);
    if (!source) continue;
    const blend = event.plotId !== undefined ? new Map([[event.plotId, event.quantity]]) : take(source, event.quantity);
    const destination = event.plotId !== undefined ? event.lotId : event.childLotId;
    if (destination) {
      add(stock.get(destination)!, blend);
      add(received.get(destination)!, blend);
    }
    if (event.transactionId) byTransaction.set(event.transactionId, blend);
  }
  return { stock, received, byTransaction, edges: linked, net };
}

export function attribution(blend: Blend | undefined, visible: (plot: string) => boolean = () => true) {
  const values = new Map<string | null, number>();
  for (const [plot, amount] of blend ?? []) {
    const key = plot && visible(plot) ? plot : null;
    values.set(key, (values.get(key) ?? 0) + amount);
  }
  const total = [...values.values()].reduce((a, b) => a + b, 0);
  return [...values].filter(([, amount]) => amount > 0)
    .map(([plotId, amount]) => ({ plotId, kg: kg(amount), sharePct: total ? amount / total * 100 : 0 }))
    .sort((a, b) => b.kg - a.kg || (a.plotId ?? "").localeCompare(b.plotId ?? ""));
}
