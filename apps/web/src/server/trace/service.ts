import { z } from "zod";
import type { SessionUser } from "../auth/access";
import { kg, missing, page, pageQuery, supplierNetwork, uuidQuery, visiblePlot, type Reader } from "../domain/context";
import { commerce, indexById, posted, registry } from "../domain/data";
import { procurement, riskPolicy } from "../domain/policy";
import { groupBy, largestShortfall, ledgerByLot, massBalance } from "../ledger/balance";
import { assessMassBalance } from "../risk/engine";
import { attribution, traceBlend } from "./engine";

export const traceQuery = z.object({
  kind: z.enum(["PLOT", "TRANSACTION", "LOT", "INTAKE"]), id: z.uuid(), seasonId: z.uuid().optional(),
  direction: z.enum(["backward", "forward", "both"]).default("both"),
});
export const traceSearchQuery = pageQuery.extend(uuidQuery.shape).extend({ kindFilter: traceQuery.shape.kind.optional() });

export async function traceGraph(db: Reader, actor: SessionUser, input: unknown) {
  const query = traceQuery.parse(input);
  const [reg, data, network, policy, riskRules] = await Promise.all([
    registry(db, actor), commerce(db, actor, query.seasonId), supplierNetwork(db, actor), procurement(db, actor), riskPolicy(db, actor),
  ]);
  const lotById = indexById(data.lots);
  const plotById = indexById(reg.plots);
  const supplierById = indexById(reg.suppliers);
  const vehicleById = indexById(reg.vehicles);
  const txnById = indexById(data.transactions);
  const intake = query.kind === "INTAKE" ? data.intakes.find((row) => row.id === query.id) : undefined;
  const txn = query.kind === "TRANSACTION" ? txnById.get(query.id) : intake ? txnById.get(intake.transactionId) : undefined;
  const lot = query.kind === "LOT" ? lotById.get(query.id) : txn?.lotId ? lotById.get(txn.lotId) : undefined;
  const plot = query.kind === "PLOT" ? plotById.get(query.id) : undefined;
  const showSupplier = (id: string) => !network || network.has(id);
  const showPlot = (id: string) => !!plotById.get(id) && visiblePlot(plotById.get(id)?.farmer?.supplierId, network);
  if (query.kind === "PLOT" ? !plot || !showPlot(plot.id) : query.kind === "LOT" ? !lot || !showSupplier(lot.holderId)
    : !txn || !showSupplier(txn.supplierId)) throw missing("ไม่พบรายการสำหรับ Traceability");
  const trace = traceBlend(data);
  const ledger = data.ledger.filter((entry) => showSupplier(entry.holderId));
  const shortfalls = [...ledgerByLot({ ...data, ledger }).values()].flatMap((entries) => {
    const issue = largestShortfall(massBalance(entries, policy.mass_balance_tolerance).timeline);
    return issue ? [{ issue, lotId: entries[0].lotId, holderSeason: entries[0].holderId + ":" + entries[0].seasonId }] : [];
  });
  const lotIssues = groupBy(shortfalls, (row) => row.lotId);
  const holderIssues = groupBy(shortfalls, (row) => row.holderSeason);
  type Risk = ReturnType<typeof assessMassBalance>;
  type Node = { id: string; kind: string; code: string; label: string; entityId: string | null; lane: number;
    lotRisk?: Risk; holderRisk?: Risk };
  type Edge = { id: string; source: string; target: string; kg: number; kind: string; broken: boolean; transactionId?: string };
  const nodes = new Map<string, Node>();
  const edges: Edge[] = [];
  function node(kind: string, id: string, code: string, label: string, lane: number, entityId: string | null = id) {
    const key = kind + ":" + id;
    nodes.set(key, { id: key, kind, code, label, entityId, lane });
    return key;
  }
  function lotNode(id: string) {
    const row = lotById.get(id);
    if (!row) return unknown(id);
    if (!showSupplier(row.holderId)) return node("RESTRICTED", "network", "", "นอกเครือข่ายที่เข้าถึงได้", 2, null);
    const holder = supplierById.get(row.holderId);
    const lane = holder?.type === "FACTORY" ? 5 : holder?.type === "COLLECTOR" ? 2 : holder?.type === "TRANSPORTER" ? 4 : 3;
    const key = "LOT:" + id;
    if (nodes.has(key)) return key;
    node("LOT", id, row.code, holder?.name ?? row.code, lane);
    const result = nodes.get(key)!;
    result.lotRisk = assessMassBalance(largestShortfall(lotIssues.get(id)?.map(({ issue }) => issue) ?? [])?.id, riskRules);
    result.holderRisk = assessMassBalance(largestShortfall(holderIssues.get(row.holderId + ":" + row.seasonId)?.map(({ issue }) => issue) ?? [])?.id, riskRules);
    return key;
  }
  const unknown = (id: string) => node("UNKNOWN", id, "", "ไม่ทราบที่มา", 0, null);
  function connect(id: string, source: string, target: string, quantity: number, kind: string, transactionId?: string) {
    edges.push({ id, source, target, kg: quantity, kind, broken: source.startsWith("UNKNOWN:"), transactionId });
  }
  function purchaseSources(plotId: string) {
    const source = plotById.get(plotId)!;
    const plotKey = node("PLOT", plotId, source.code, source.code, 0);
    const farmer = source.farmer;
    return { plotKey, farmer };
  }
  const considered = data.transactions.filter((row) => (!lot || row.seasonId === lot.seasonId)
    && ["PURCHASE", "INTAKE", "TRANSFER"].includes(row.type) && posted(row));
  for (const row of considered) {
    if (!row.lotId || !showSupplier(row.supplierId) || row.type !== "PURCHASE") continue;
    const quantity = kg(trace.net.get(row.id) ?? 0);
    if (!quantity) continue;
    const target = lotNode(row.lotId);
    let source = unknown(row.id);
    if (row.sourcePlotId && showPlot(row.sourcePlotId)) {
      const { plotKey, farmer } = purchaseSources(row.sourcePlotId);
      source = farmer ? node("FARMER", farmer.id + ":" + row.sourcePlotId, farmer.code, farmer.name, 1, farmer.id) : plotKey;
      if (farmer) connect(row.id + ":plot", plotKey, source, quantity, "HARVEST", row.id);
    } else if (row.sourcePlotId) {
      nodes.delete(source);
      source = node("RESTRICTED", "plots", "", "แปลงนอกเครือข่ายที่เข้าถึงได้", 0, null);
    }
    connect(row.id, source, target, quantity, "PURCHASE", row.id);
  }
  for (const edge of trace.edges) {
    const parent = lotById.get(edge.parentLotId)!;
    const child = lotById.get(edge.childLotId)!;
    if (lot && child.seasonId !== lot.seasonId) continue;
    if (!showSupplier(parent.holderId) && !showSupplier(child.holderId)) continue;
    const quantity = edge.txn ? kg(trace.net.get(edge.txn.id) ?? 0) : Number(edge.quantityKg);
    if (!quantity) continue;
    const source = lotNode(parent.id);
    const target = lotNode(child.id);
    const truck = edge.txn?.vehicleId && showSupplier(parent.holderId) && showSupplier(child.holderId)
      ? vehicleById.get(edge.txn.vehicleId) : undefined;
    const transactionId = edge.txn && showSupplier(edge.txn.supplierId) ? edge.txn.id : undefined;
    const edgeId = network && (!showSupplier(parent.holderId) || !showSupplier(child.holderId))
      ? source + ":" + target + ":" + edges.length : edge.id;
    if (truck && child.holderId !== parent.holderId && supplierById.get(child.holderId)?.type === "FACTORY") {
      const via = node("VEHICLE", truck.id + ":" + edge.id, truck.code, truck.registration, 4, truck.id);
      connect(edgeId + ":truck", source, via, quantity, edge.kind, transactionId);
      connect(edgeId, via, target, quantity, edge.kind, transactionId);
    } else connect(edgeId, source, target, quantity, edge.kind, transactionId);
  }
  const withOrigin = new Set(edges.map((edge) => edge.target));
  for (const row of data.lots) {
    if (!showSupplier(row.holderId) || lot && row.seasonId !== lot.seasonId) continue;
    const target = lotNode(row.id);
    const unknownKg = attribution(trace.received.get(row.id)).find(({ plotId }) => !plotId)?.kg ?? 0;
    if (!withOrigin.has(target)) connect(row.id + ":missing", unknown(row.id), target, unknownKg, "MISSING_PARENT");
    else {
      const directUnknown = considered.filter((entry) => entry.type === "INTAKE" && entry.lotId === row.id
        && !trace.edges.some((edge) => edge.txn?.id === entry.id));
      for (const entry of directUnknown) connect(entry.id + ":missing", unknown(entry.id), target, kg(trace.net.get(entry.id) ?? 0), "MISSING_PARENT", entry.id);
    }
  }
  const focusedBlend = txn ? trace.byTransaction.get(txn.id) : undefined;
  const focused = txn ? edges.filter((edge) => edge.transactionId === txn.id) : [];
  const root = plot ? node("PLOT", plot.id, plot.code, plot.code, 0)
    : focused.length ? focused.at(-1)!.target : lot ? lotNode(lot.id)
    : node("TRANSACTION", txn!.id, txn!.code, txn!.code, 2);
  const selected = new Set([root]);
  const chosen = new Set<string>();
  const walk = (start: string[], forward: boolean) => {
    const seen = new Set<string>();
    while (start.length) {
      const current = start.pop()!;
      if (seen.has(current) || current.startsWith("RESTRICTED:")) continue;
      seen.add(current);
      for (const edge of edges) {
        if ((forward ? edge.source : edge.target) !== current) continue;
        if (forward && plot && edge.transactionId && !trace.byTransaction.get(edge.transactionId)?.get(plot.id)) continue;
        if (!forward && focusedBlend && (edge.kind === "PURCHASE" || edge.kind === "HARVEST") && edge.transactionId
          && ![...(trace.byTransaction.get(edge.transactionId)?.keys() ?? [])].some((plotId) => focusedBlend.has(plotId))) continue;
        selected.add(edge.source);
        selected.add(edge.target);
        chosen.add(edge.id);
        start.push(forward ? edge.target : edge.source);
      }
    }
  };
  if (focused.length) {
    for (const edge of focused) {
      selected.add(edge.source); selected.add(edge.target); chosen.add(edge.id);
    }
    if (query.direction !== "forward" || txn?.type === "INTAKE") walk(focused.map((edge) => edge.source), false);
    if (query.direction !== "backward" && txn?.type !== "INTAKE") walk(focused.map((edge) => edge.target), true);
  } else {
    if (!plot && query.direction !== "forward") walk([root], false);
    if (plot || query.kind === "LOT" && query.direction !== "backward") walk([root], true);
  }
  const sources = (blend: Parameters<typeof attribution>[0]) => attribution(blend, showPlot);
  const rootBlend = txn ? focusedBlend : lot ? trace.received.get(lot.id) : undefined;
  const unattributed = attribution(rootBlend).find(({ plotId }) => !plotId);
  if (unattributed && ![...selected].some((key) => key.startsWith("UNKNOWN:"))) {
    const key = unknown("unattributed");
    connect("unattributed", key, root, unattributed.kg, "MISSING_PARENT");
    selected.add(key);
    chosen.add("unattributed");
  }
  return {
    mode: "MASS_BALANCE", noticeTh: "การย้อนรอยใช้สัดส่วนตามสมดุลมวล", root, nodes: [...nodes.values()].filter((item) => selected.has(item.id)),
    edges: edges.filter((edge) => chosen.has(edge.id)),
    attribution: sources(rootBlend),
    plotCodes: Object.fromEntries(reg.plots.filter((plot) => showPlot(plot.id)).map((plot) => [plot.id, plot.code])),
    attributionByNode: Object.fromEntries([...selected].filter((key) => key.startsWith("LOT:"))
      .map((key) => [key, sources(trace.received.get(key.slice(4)))])),
  };
}

export async function traceSearch(db: Reader, actor: SessionUser, input: unknown) {
  const query = traceSearchQuery.parse(input);
  const [reg, data, network] = await Promise.all([
    registry(db, actor), commerce(db, actor, query.seasonId), supplierNetwork(db, actor),
  ]);
  const txns = indexById(data.transactions);
  const visible = (id: string | undefined) => !network || !!id && network.has(id);
  const rows = [
    ...reg.plots.filter((row) => showPlot(row.farmer?.supplierId)).map(({ id, code }) => ({ id, code, kind: "PLOT" })),
    ...data.transactions.filter((row) => visible(row.supplierId)).map(({ id, code, externalRef }) => ({ id, code, kind: "TRANSACTION", externalRef })),
    ...data.lots.filter((row) => visible(row.holderId)).map(({ id, code }) => ({ id, code, kind: "LOT" })),
    ...data.intakes.filter((row) => visible(row.factoryId)).map(({ id, transactionId }) => ({
      id, code: txns.get(transactionId)?.code ?? id, kind: "INTAKE", externalRef: txns.get(transactionId)?.externalRef,
    })),
  ].filter((row) => (!query.kindFilter || query.kindFilter === row.kind) &&
    (!query.q || [row.code, row.id, "externalRef" in row ? row.externalRef : ""].join(" ").toLowerCase().includes(query.q.toLowerCase())));
  return page(rows.sort((a, b) => Number(b.kind === "INTAKE") - Number(a.kind === "INTAKE")
    || a.code.localeCompare(b.code) || a.kind.localeCompare(b.kind)), query);

  function showPlot(supplierId: string | null | undefined) { return visiblePlot(supplierId, network); }
}
