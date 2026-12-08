import { grams } from "../domain/context";
import type { Commerce, Registry } from "../domain/data";
import type { procurement, riskPolicy, RiskCode } from "../domain/policy";
import type { Finding } from "../anomaly/detectors";
import { groupBy } from "../ledger/balance";
import { quotaStorage, salesEligibility } from "../quota/service";
import { linkedTransfers, netWeights } from "../trace/engine";

type Rules = Awaited<ReturnType<typeof riskPolicy>>;
type Assessment = { score: number; level: "LOW" | "MEDIUM" | "HIGH" | "INSUFFICIENT_DATA" };
export type RiskReason = { code: string; points: number; message_th: string; evidence_ref: string };

export function riskLevel(score: number, insufficient: boolean, { high, medium }: Rules["thresholds"]): Assessment {
  if (score >= high) return { score, level: "HIGH" };
  if (insufficient) return { score, level: "INSUFFICIENT_DATA" };
  return { score, level: score >= medium ? "MEDIUM" : "LOW" };
}

export function assessMassBalance(violationId: string | undefined, rules: Rules) {
  const score = violationId ? rules.points.MASS_BALANCE_VIOLATION : 0;
  const reasons: RiskReason[] = violationId && score > 0 ? [{
    code: "MASS_BALANCE_VIOLATION", points: score, message_th: "น้ำหนักจ่ายออกเกินยอดคงเหลือของล็อต",
    evidence_ref: "LEDGER:" + violationId,
  }] : [];
  return { ...riskLevel(score, false, rules.thresholds), reasons, rulesVersion: rules.version };
}

export function assess(reg: Registry, data: Commerce, findings: Finding[],
  policy: Awaited<ReturnType<typeof procurement>>, rules: Rules, seasonId?: string) {
  const net = netWeights(data);
  const lotsFrom = groupBy(linkedTransfers(data).filter((edge) => !edge.txn || (net.get(edge.txn.id) ?? 0) > 0),
    (edge) => edge.parentLotId);
  const purchases = groupBy(data.transactions.filter((row) => row.type === "PURCHASE" && row.sourcePlotId), (row) => row.sourcePlotId!);
  const quotas = new Map(data.quotas.map((row) => [row.plotId + ":" + row.seasonId, row]));
  const seasons = reg.seasons.filter((row) => !seasonId || row.id === seasonId);
  return reg.plots.flatMap((plot) => (seasons.length ? seasons : seasonId ? [] : [{ id: null }]).map((season) => {
    const reasons = new Map<string, RiskReason>();
    function add(code: RiskCode, message_th: string, evidence_ref: string) {
      const points = rules.points[code];
      if (points > 0 && !reasons.has(code)) reasons.set(code, { code, points, message_th, evidence_ref });
    }
    const insufficiency = findings.find((item) => item.type === "INSUFFICIENT_DATA" && item.plotId === plot.id);
    const model = plot.stale || insufficiency ? undefined : plot.model;
    if (model?.modelStatus === "RED") add("ML_RED", "ผลโมเดลพบสัญญาณความเสี่ยง", "model:" + model.id);
    if (model?.modelStatus === "AMBER") add("ML_AMBER", "ผลโมเดลแนะนำให้ตรวจเพิ่ม", "model:" + model.id);
    const insufficient = !model?.modelStatus;
    const insufficiencyCode = insufficiency?.reasonCode ?? "ML_NO_RESULT";
    if (insufficient) reasons.set(insufficiencyCode, {
      code: insufficiencyCode, points: 0, message_th: insufficiency?.explanationTh ?? "ยังไม่มีผลโมเดลที่ใช้ประเมินได้",
      evidence_ref: "plot:" + plot.id,
    });

    const quota = quotas.get(plot.id + ":" + season.id);
    if (quota) {
      const used = grams(quota.consumedKg);
      const { cap } = quotaStorage(plot, policy);
      if (used > cap) add("QUOTA_OVER_100", "ยอดขายสุทธิเกินเพดานผลผลิต", "quota:" + quota.id);
      else if (cap > 0 && used >= cap * 0.9) add("QUOTA_90_100", "ยอดขายแตะร้อยละ 90 ของเพดานผลผลิต", "quota:" + quota.id);
      const eligibility = salesEligibility(plot);
      if (used > 0 && eligibility === "INELIGIBLE") {
        add("SALES_ON_INELIGIBLE_PLOT", "มียอดขายจากแปลงที่ไม่มีสิทธิ์รับซื้อ", "quota:" + quota.id);
      }
      if (used > 0 && eligibility === "PROVISIONAL") add("SALES_ON_PENDING_PLOT", "มียอดขายจากแปลงที่ยังไม่ยืนยันสิทธิ์", "quota:" + quota.id);
    }

    const linkedLots = new Set<string>();
    const pending = (purchases.get(plot.id) ?? []).filter((row) => row.seasonId === season.id && row.lotId
      && (net.get(row.id) ?? 0) > 0).map((row) => row.lotId!);
    while (pending.length) {
      const id = pending.pop()!;
      if (linkedLots.has(id)) continue;
      linkedLots.add(id);
      for (const edge of lotsFrom.get(id) ?? []) pending.push(edge.childLotId);
    }

    let maxOverlap = 0;
    let overlapRef = "";
    for (const item of findings) {
      if (item.seasonId && item.seasonId !== season.id) continue;
      const related = item.relatedEntities.plotIds?.includes(plot.id);
      const lotRelated = item.relatedEntities.lotIds?.some((id) => linkedLots.has(id));
      if (!related && !lotRelated) continue;
      const evidenceRef = (item.evidence[0]?.kind ?? "PLOT") + ":" + (item.evidence[0]?.id ?? plot.id);
      if (item.type === "POLYGON_OVERLAP" && related) {
        if (item.reasonCode === "DUPLICATE_GEOMETRY") add("DUPLICATE_GEOMETRY", "ขอบเขตแปลงครอบคลุมพื้นที่เดียวกัน", evidenceRef);
        const pct = item.evidence.find((entry) => entry.kind === "PLOT" && entry.id === plot.id)?.details?.overlapPct;
        if (typeof pct === "number" && pct > maxOverlap) { maxOverlap = pct; overlapRef = evidenceRef; }
      }
      if (item.type === "DUPLICATE_TRANSACTION" && related) add("DUPLICATE_TXN", "พบเอกสารธุรกรรมที่อาจซ้ำ", evidenceRef);
      if (item.type === "MASS_BALANCE_VIOLATION") {
        const lotId = item.relatedEntities.lotIds?.find((id) => linkedLots.has(id));
        if (lotId) add("LINKED_LOT_ISSUE", "ล็อตที่เชื่อมโยงมีรายการสมดุลมวลที่ต้องตรวจสอบ", "LOT:" + lotId);
      }
      if (item.type === "MISSING_TRACEABILITY" && related) add("MISSING_TRACE", "ข้อมูลแปลงหรือล็อตต้นทางขาดหาย", evidenceRef);
    }
    if (maxOverlap > 20) add("OVERLAP_GT_20", "พื้นที่แปลงซ้อนเกินร้อยละ 20", overlapRef);
    else if (maxOverlap >= 5) add("OVERLAP_5_20", "พื้นที่แปลงซ้อนร้อยละ 5 ถึง 20", overlapRef);
    const points = [...reasons.values()].sort((a, b) => a.code.localeCompare(b.code));
    const score = points.reduce((total, reason) => total + reason.points, 0);
    return { ...riskLevel(score, insufficient, rules.thresholds), plotId: plot.id,
      seasonId: season.id, reasons: points, rulesVersion: rules.version };
  }));
}
