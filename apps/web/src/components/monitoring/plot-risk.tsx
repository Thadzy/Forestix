import type { ReactNode } from "react";
import { quantity } from "@/shared/monitoring";
import type { RiskReason } from "@/server/risk/engine";
import { StatusChip } from "./ui";

export function PlotRisk({ assessment, modelStatus, reference }: {
  assessment?: { level: string; score: number; reasons: RiskReason[] };
  modelStatus?: string | null;
  reference?: (reason: RiskReason) => ReactNode;
}) {
  if (!assessment) return <p className="muted">ยังไม่มีผลประเมินความเสี่ยง</p>;
  const reasons = [...assessment.reasons].sort((a, b) => b.points - a.points);
  return <>
    <div className="status-group"><StatusChip kind="risk" value={assessment.level} />
      <strong className="mono">{quantity(assessment.score, 0)} คะแนน</strong></div>
    {modelStatus === "GREEN" && assessment.level === "HIGH" && <p className="muted">
      GREEN คือผลวิเคราะห์จาก Forestix ส่วนคะแนนความเสี่ยงรวมสัญญาณจากยอดขาย ขอบแปลง และธุรกรรมตามรายการด้านล่าง
    </p>}
    {reasons.length ? <ul className="reason-list">{reasons.map((reason) => <li key={reason.code}>
      <div><code>{reason.code}</code><span className="mono">{reason.points > 0 ? "+" : ""}{quantity(reason.points, 0)} คะแนน</span></div>
      <p>{reason.message_th}</p>{reference?.(reason)}
    </li>)}</ul> : <p className="muted">ไม่พบปัจจัยที่เพิ่มคะแนนตามกฎชุดนี้</p>}
  </>;
}
