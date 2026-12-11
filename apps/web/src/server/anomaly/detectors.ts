import type { anomalyTypes, caseTypes } from "../../shared/domain";
import { grams } from "../domain/context";
import { indexById, posted, type Commerce, type Registry, type TxnRow } from "../domain/data";
import { intersectsBounds, overlap, plotGeometry } from "../geo/geometry";
import { groupBy, ledgerByLot, massBalance } from "../ledger/balance";
import { quotaStorage, salesEligibility } from "../quota/service";
import { linkedTransfers, netWeights, txnOrder } from "../trace/engine";
import { compareTransactionCodes } from "../transactions/codes";
import type { procurement } from "../domain/policy";

export type AnomalyType = (typeof anomalyTypes)[number];
type CaseType = (typeof caseTypes)[number];
export type Entities = {
  plotIds?: string[]; transactionIds?: string[]; lotIds?: string[]; supplierIds?: string[];
  farmerIds?: string[]; vehicleIds?: string[];
};
export type Evidence = { kind: string; id: string; details?: Record<string, number | string | boolean> };
export type Finding = {
  type: CaseType; seasonId?: string; plotId?: string; severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  subjects: string[]; reasonCode: string; explanationTh: string; relatedEntities: Entities;
  evidence: Evidence[]; synthetic: boolean;
};
export const findingKey = (type: CaseType, subjects: string[], season?: string | null) =>
  [type, [...subjects].sort().join("+"), season ?? "ALL"].join(":");

export type GpsSignal = {
  vehicleId: string; transactionId: string; longitude: number; latitude: number;
  district: string; bounds: [number, number, number, number];
};

type DetectionScope = {
  plotIds: Set<string>; lotIds: Set<string>; transactionIds: Set<string>; duplicatePeers: TxnRow[];
};

export function detect(reg: Registry, data: Commerce, policy: Awaited<ReturnType<typeof procurement>>, gps: GpsSignal[] = [],
  scope?: DetectionScope) {
  const result: Finding[] = [];
  const plots = indexById(reg.plots);
  const txns = indexById(data.transactions);

  const vehicles = indexById(reg.vehicles);
  const net = netWeights(data);
  const plotTxns = groupBy(data.transactions.filter((row) => row.sourcePlotId), (row) => row.sourcePlotId!);
  const plotScopes = (ids: string[]) => [...new Set(ids.flatMap((id) => {
    const supplier = plots.get(id)?.farmer?.supplierId;
    return supplier ? [supplier] : [];
  }))];
  const validPlots = reg.plots.filter((plot) => {
    const { model, stale, analysisJob } = plot;
    const valid = plotGeometry.safeParse(plot.geometry).success;
    const failed = analysisJob?.state === "FAILED";
    const base = {
      plotId: plot.id, subjects: [plot.id], relatedEntities: { plotIds: [plot.id], supplierIds: plotScopes([plot.id]) },
      synthetic: plot.provenance === "SYNTHETIC" && (!model || model.provenance === "MOCK" || model.provenance === "SYNTHETIC"),
      evidence: [{ kind: "PLOT", id: plot.id }, ...(model ? [{ kind: "MODEL_RESULT", id: model.id }] : []),
        ...(model?.evidenceId ? [{ kind: "SVG", id: model.evidenceId }] : [])],
    };
    if (scope && !scope.plotIds.has(plot.id)) return valid;
    if (!valid || stale || failed || model?.modelStatus === null || analysisJob?.outcome === "NO_RESULT") result.push({
      ...base, type: "INSUFFICIENT_DATA", severity: "MEDIUM",
      reasonCode: !valid ? "INVALID_GEOMETRY" : stale ? "STALE_MODEL_RESULT" : failed ? "ANALYSIS_JOB_FAILED" : "ML_NO_RESULT",
      explanationTh: !valid ? "ขอบเขตแปลงขาดหายหรือไม่ถูกต้อง" : stale ? "ขอบเขตแปลงถูกแก้หลังการวิเคราะห์ล่าสุด"
        : failed ? "งานวิเคราะห์แปลงล่าสุดไม่สำเร็จ" : "งานวิเคราะห์ไม่พบผลสำหรับแปลงนี้",
      evidence: failed ? [...base.evidence, { kind: "ANALYSIS_JOB", id: analysisJob.id }] : base.evidence,
    });
    else if (model?.modelStatus === "RED") result.push({
      ...base, type: "DEFORESTATION_RISK", severity: "HIGH", reasonCode: "ML_RED",
      explanationTh: "ผลโมเดลระบุสัญญาณการเปลี่ยนแปลงป่าหลังวันตัดเกณฑ์ ควรตรวจหลักฐานประกอบ",
    });
    else if (model?.modelStatus === "AMBER") result.push({
      ...base, type: "MODEL_REVIEW_REQUIRED", severity: "MEDIUM", reasonCode: "ML_AMBER",
      explanationTh: "ผลโมเดลอยู่ในสถานะ AMBER และต้องให้เจ้าหน้าที่ตรวจสอบ",
    });
    return valid;
  });

  const bounds = validPlots.map((plot) => ({
    plot, minLng: Number(plot.minLng) - 1e-8, minLat: Number(plot.minLat) - 1e-8,
    maxLng: Number(plot.maxLng) + 1e-8, maxLat: Number(plot.maxLat) + 1e-8,
  })).sort((a, b) => a.minLng - b.minLng || a.plot.id.localeCompare(b.plot.id));
  for (let i = 0; i < bounds.length; i++) {
    const a = bounds[i];
    for (let j = i + 1; j < bounds.length && bounds[j].minLng <= a.maxLng; j++) {
      const b = bounds[j];
      if (scope && !scope.plotIds.has(a.plot.id) && !scope.plotIds.has(b.plot.id)) continue;
      if (!intersectsBounds(a, b)) continue;
      const hit = overlap(a.plot.geometry, b.plot.geometry);
      if (!hit) continue;
      const ids = [a.plot.id, b.plot.id].sort();
      const max = Math.max(hit.percentA, hit.percentB);
      result.push({
        type: "POLYGON_OVERLAP", subjects: ids, plotId: ids[0], synthetic: [a.plot, b.plot].every((plot) => plot.provenance === "SYNTHETIC"),
        severity: hit.duplicate ? "HIGH" : max > 20 ? "MEDIUM" : "LOW",
        reasonCode: hit.duplicate ? "DUPLICATE_GEOMETRY" : "OVERLAPPING_PLOTS",
        explanationTh: hit.duplicate ? "ขอบเขตสองแปลงครอบคลุมพื้นที่เดียวกัน" : "พบพื้นที่ซ้อนกันระหว่างสองแปลง",
        relatedEntities: { plotIds: ids, supplierIds: plotScopes(ids) },
        evidence: [
          { kind: "PLOT", id: a.plot.id, details: { overlapPct: hit.percentA, squareMeters: hit.squareMeters } },
          { kind: "PLOT", id: b.plot.id, details: { overlapPct: hit.percentB, squareMeters: hit.squareMeters } },
        ],
      });
    }
  }

  for (const row of data.quotas) {
    if (scope && !scope.plotIds.has(row.plotId)) continue;
    const plot = plots.get(row.plotId);
    if (!plot) continue;
    const consumed = grams(row.consumedKg);
    const { approved, cap } = quotaStorage(plot, policy);
    const ineligible = consumed > 0 && salesEligibility(plot) === "INELIGIBLE";
    if (consumed <= cap && !ineligible) continue;
    const purchases = (plotTxns.get(plot.id) ?? []).filter((entry) => entry.seasonId === row.seasonId
      && entry.type === "PURCHASE" && (net.get(entry.id) ?? 0) > 0);
    const base = {
      subjects: [plot.id], plotId: plot.id, seasonId: row.seasonId,
      synthetic: purchases.length > 0 && purchases.every((entry) => entry.provenance === "SYNTHETIC"),
      relatedEntities: { plotIds: [plot.id], transactionIds: purchases.map(({ id }) => id), supplierIds: plotScopes([plot.id]) },
      evidence: [{ kind: "QUOTA", id: row.id, details: { consumedKg: consumed / 1000, approvedKg: approved / 1000, capKg: cap / 1000 } }],
    };
    if (consumed > cap) {
      const overPct = cap > 0 ? (consumed - cap) / cap * 100 : 100;
      result.push({
        ...base, type: "YIELD_MISMATCH", severity: overPct >= 20 ? "HIGH" : overPct >= 10 ? "MEDIUM" : "LOW",
        reasonCode: "WEIGHT_OVER_CAP", explanationTh: "ยอดขายสุทธิเกินเพดานผลผลิตตามพื้นที่ในฤดูกาล",
      });
    }
    if (ineligible) result.push({
      ...base, type: "SALES_ON_INELIGIBLE_PLOT", severity: "HIGH", reasonCode: "SALES_ON_INELIGIBLE_PLOT",
      explanationTh: "พบยอดขายจากแปลงที่ไม่มีสิทธิ์รับซื้อหรือมีผล RED ที่ยังไม่ได้รับการยืนยันว่าไม่บุกรุก",
    });
  }

  const seen = new Map<string, Commerce["transactions"][number]>();
  const transfers = linkedTransfers(data);
  const parents = new Set(transfers.filter((edge) => !edge.txn || (net.get(edge.txn.id) ?? 0) > 0).map((edge) => edge.childLotId));
  const incoming = new Set(transfers.flatMap((edge) => edge.txn ? [edge.txn.id] : []));
  const sourceLots = new Set(data.transactions.filter((row) => row.type === "PURCHASE" && row.sourcePlotId
    && row.lotId && (net.get(row.id) ?? 0) > 0).map(({ lotId }) => lotId!));
  function missingOrigin(row: Commerce["transactions"][number], reasonCode: string) {
    result.push({
      type: "MISSING_TRACEABILITY", subjects: [row.id], seasonId: row.seasonId, plotId: row.sourcePlotId ?? undefined,
      synthetic: row.provenance === "SYNTHETIC", severity: "HIGH", reasonCode,
      explanationTh: "ข้อมูลล็อตหรือแปลงต้นทางขาดหาย ทำให้ย้อนรอยธุรกรรมได้ไม่ครบ",
      relatedEntities: { transactionIds: [row.id], lotIds: row.lotId ? [row.lotId] : [],
        plotIds: row.sourcePlotId ? [row.sourcePlotId] : [], supplierIds: [row.supplierId] },
      evidence: [{ kind: "TRANSACTION", id: row.id }],
    });
  }
  const candidates = scope ? data.transactions.filter(({ id }) => scope.transactionIds.has(id)) : data.transactions;
  const duplicateRows = scope ? [...candidates, ...scope.duplicatePeers] : [...candidates];
  for (const row of duplicateRows.sort((a, b) => +a.createdAt - +b.createdAt
    || Number(a.status === "SUSPECTED_DUPLICATE") - Number(b.status === "SUSPECTED_DUPLICATE")
    || compareTransactionCodes(a.code, b.code) || txnOrder(a, b))) {
    if (!["PURCHASE", "TRANSFER", "INTAKE"].includes(row.type)) continue;
    if (row.status !== "REJECTED" && row.status !== "CANCELLED" && row.duplicateDecision !== "DISTINCT") {
      const peer = seen.get(row.documentHash);
      if (!peer) seen.set(row.documentHash, row);
      else if (!scope || scope.transactionIds.has(row.id)) result.push({
        type: "DUPLICATE_TRANSACTION", subjects: [row.id], seasonId: row.seasonId, plotId: row.sourcePlotId ?? undefined,
        synthetic: row.provenance === "SYNTHETIC", severity: "MEDIUM", reasonCode: "SAME_DOCUMENT_HASH",
        explanationTh: "พบธุรกรรมที่มีลายนิ้วมือเอกสารตรงกับรายการก่อนหน้า",
        relatedEntities: { transactionIds: [row.id, peer.id], plotIds: row.sourcePlotId ? [row.sourcePlotId] : [],
          supplierIds: [...new Set([row.supplierId, peer.supplierId])] },
        evidence: [{ kind: "TRANSACTION", id: row.id }, { kind: "TRANSACTION", id: peer.id }],
      });
    }
    if (scope && !scope.transactionIds.has(row.id)) continue;
    if (!posted(row) || (net.get(row.id) ?? 0) <= 0) continue;
    if (row.type === "PURCHASE" && (!row.sourcePlotId || !row.lotId)) {
      missingOrigin(row, row.sourcePlotId ? "MISSING_PURCHASE_LOT" : "MISSING_SOURCE_PLOT");
    } else if (row.type === "INTAKE" && (!incoming.has(row.id) || !row.lotId || !parents.has(row.lotId))) missingOrigin(row, "MISSING_PARENT_LOT");
    else if (row.type === "TRANSFER" && (!row.lotId || !sourceLots.has(row.lotId) && !parents.has(row.lotId))) {
      missingOrigin(row, "MISSING_PARENT_LOT");
    }
  }

  const activeIntakeLots = new Set(data.transactions.filter((row) =>
    row.type === "INTAKE" && row.lotId && (net.get(row.id) ?? 0) > 0).map(({ lotId }) => lotId));
  const olderPurchaseLots = new Set(data.transactions.filter((row) => row.type === "PURCHASE" && row.lotId
    && (net.get(row.id) ?? 0) > 0).map(({ lotId }) => lotId));
  // A movement can contribute evidence in two lots under the same finding key.
  const ledgerPeers = scope ? new Set(data.ledger.filter((row) => scope.lotIds.has(row.lotId)).map((row) => row.transactionId)) : undefined;
  ledgerPeers?.delete(null);
  for (const entries of ledgerByLot(data).values()) {
    const { lotId, holderId, seasonId } = entries[0];
    const selectedLot = !scope || scope.lotIds.has(lotId);
    if (selectedLot && !parents.has(lotId) && !olderPurchaseLots.has(lotId) && !activeIntakeLots.has(lotId)
      && entries.some((entry) => entry.movement === "OPENING" && grams(entry.quantityKg) > 0)) {
      result.push({
        type: "MISSING_TRACEABILITY", subjects: [lotId], seasonId, synthetic: entries.every((entry) => entry.provenance === "SYNTHETIC"),
        severity: "MEDIUM", reasonCode: "MISSING_PARENT_LOT", explanationTh: "ล็อตมียอดเปิดโดยไม่มีข้อมูลแปลงหรือล็อตต้นทาง",
        relatedEntities: { lotIds: [lotId], supplierIds: [holderId] }, evidence: [{ kind: "LOT", id: lotId }],
      });
    }
    if (!selectedLot && !entries.some((entry) => ledgerPeers?.has(entry.transactionId))) continue;
    for (const row of massBalance(entries, policy.mass_balance_tolerance).timeline.filter((entry) => entry.violation)) {
      if (!selectedLot && !ledgerPeers?.has(row.transactionId)) continue;
      const txn = row.transactionId ? txns.get(row.transactionId) : undefined;
      const { lotId, holderId, seasonId, provenance } = entries[0];
      result.push({
        type: "MASS_BALANCE_VIOLATION", subjects: [txn?.id ?? row.id], seasonId, plotId: txn?.sourcePlotId ?? undefined,
        synthetic: (txn?.provenance ?? provenance) === "SYNTHETIC", severity: "HIGH", reasonCode: "OUT_ABOVE_AVAILABLE",
        explanationTh: "น้ำหนักจ่ายออกเกินยอดคงเหลือและค่าคลาดเคลื่อนที่กำหนด",
        relatedEntities: { lotIds: [lotId], supplierIds: [holderId, ...(txn && txn.supplierId !== holderId ? [txn.supplierId] : [])],
          transactionIds: txn ? [txn.id] : [], plotIds: txn?.sourcePlotId ? [txn.sourcePlotId] : [] },
        evidence: [{ kind: "LEDGER", id: row.id, details: { varianceKg: row.varianceKg } }, { kind: "LOT", id: lotId }],
      });
    }
  }

  const phoneGroups = groupBy((scope ? [] : reg.farmers).filter((row) => row.provenance === "SYNTHETIC" && !!row.phone?.trim()),
    (row) => row.phone!.normalize("NFKC").replace(/[^a-z0-9]/gi, "").toUpperCase());
  for (const [phone, group] of phoneGroups) {
    if (!phone || group.length <= 2) continue;
    const ids = group.map(({ id }) => id).sort();
    const plotIds = reg.plots.filter((plot) => ids.includes(plot.farmerId)).map(({ id }) => id).sort();
    result.push({
      type: "IDENTITY_GPS_ANOMALY", subjects: ids, plotId: plotIds[0], synthetic: true,
      severity: "LOW", reasonCode: "SYNTHETIC_SHARED_PHONE",
      explanationTh: "สัญญาณทดลองจากข้อมูลจำลอง พบเบอร์ติดต่อซ้ำในเกษตรกรมากกว่าสองราย",
      relatedEntities: { farmerIds: ids, plotIds, supplierIds: plotScopes(plotIds) },
      evidence: ids.map((id) => ({ kind: "FARMER", id })),
    });
  }
  for (const signal of gps) {
    if (scope && !scope.transactionIds.has(signal.transactionId)) continue;
    const row = txns.get(signal.transactionId);
    const vehicle = vehicles.get(signal.vehicleId);
    const [minLng, minLat, maxLng, maxLat] = signal.bounds;
    if (row?.provenance !== "SYNTHETIC" || vehicle?.provenance !== "SYNTHETIC" || row.vehicleId !== vehicle.id) continue;
    if (signal.longitude >= minLng && signal.longitude <= maxLng && signal.latitude >= minLat && signal.latitude <= maxLat) continue;
    result.push({
      type: "IDENTITY_GPS_ANOMALY", subjects: [row.id], seasonId: row.seasonId, plotId: row.sourcePlotId ?? undefined,
      synthetic: true, severity: "LOW", reasonCode: "SYNTHETIC_GPS_OUTSIDE_DISTRICT",
      explanationTh: "สัญญาณทดลองจากข้อมูลจำลอง พบพิกัดรถนอกกรอบอำเภอที่กำหนดในชุดทดสอบ",
      relatedEntities: { vehicleIds: [vehicle.id], transactionIds: [row.id], supplierIds: [row.supplierId] },
      evidence: [{ kind: "VEHICLE", id: vehicle.id, details: { district: signal.district } }],
    });
  }

  // An overlapping pair and two ledger entries for one movement are one investigation per key.
  const deduped = new Map<string, Finding>();
  for (const finding of result) {
    const key = findingKey(finding.type, finding.subjects, finding.seasonId);
    const prior = deduped.get(key);
    if (!prior) deduped.set(key, finding);
    else {
      prior.evidence.push(...finding.evidence);
      prior.relatedEntities.lotIds = [...new Set([...(prior.relatedEntities.lotIds ?? []), ...(finding.relatedEntities.lotIds ?? [])])];
      prior.relatedEntities.supplierIds = [...new Set([...(prior.relatedEntities.supplierIds ?? []), ...(finding.relatedEntities.supplierIds ?? [])])];
    }
  }
  return [...deduped.values()];
}
