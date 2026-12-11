import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { PlotOverviewMap } from "@/components/monitoring/plot-detail-interactions";
import { PlotRisk } from "@/components/monitoring/plot-risk";
import { PageHeading, SectionHeader, StatusChip } from "@/components/monitoring/ui";
import { ProvenanceBadge } from "@/components/provenance-badge";
import { AnomalyActions } from "@/components/review/anomaly-actions";
import { EvidenceLinks } from "@/components/review/anomaly-evidence";
import { CaseWorkspace } from "@/components/review/case-workspace";
import { ReviewTable } from "@/components/review/table";
import { SyntheticContact } from "@/components/synthetic-contact";
import { openStatuses } from "@/server/anomaly/service";
import { hasRole, operatorRoles } from "@/server/auth/access";
import { pageUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { opsParams, optionalRecord, uuid } from "@/server/domain/page-params";
import { activeSeason } from "@/server/domain/season";
import { detailedPlot } from "@/server/plots/monitoring";
import { readCase } from "@/server/review/read";
import { dateTime, percent, quantity, url } from "@/shared/monitoring";
import { dateOnly } from "@/shared/dates";
import { anomalyLabels } from "@/shared/operations";
import { affectsPlotEligibility, caseModelEvidence, outcomeLabels } from "@/shared/review";

export const metadata = { title: "รายละเอียดเคส" };

export default async function CasePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, search, actor] = await Promise.all([params, searchParams.then(opsParams), pageUser()]);
  if (!uuid(id)) notFound();
  const db = database();
  const [item, season] = await Promise.all([readCase(db, actor, id).catch(optionalRecord), activeSeason(db, actor, search.season)]);
  if (!item) notFound();
  const { row, decision, visits, names, imagery } = item;
  const caseSeason = row.seasonId && row.seasonId !== season?.id ? await activeSeason(db, actor, undefined, row.seasonId) : season;
  const seasonId = row.seasonId ?? season?.id;
  const data = row.plotId ? await detailedPlot(db, actor, row.plotId, seasonId).catch(optionalRecord) : undefined;
  const plot = data?.plot;
  const model = data?.models[0];
  const modelEvidence = caseModelEvidence(row.evidence);
  const reviewModelStatus = modelEvidence ? data?.models.find(({ id }) => id === modelEvidence.id)?.modelStatus : plot?.modelStatus;
  const closed = !(openStatuses as readonly string[]).includes(row.status);
  const legacyPending = !closed && !!row.confirmationProposedBy && !row.confirmedBy;
  const awaiting = !!decision && !decision.closedAt;
  const canWrite = hasRole(actor, operatorRoles);
  const proposer = legacyPending ? row.confirmationProposedBy : awaiting ? decision.createdBy : null;
  const canSendBack = actor.roles.includes("OFFICER") && !!proposer && proposer !== actor.id;
  const link = (path: string, query: Record<string, string | undefined> = {}) => url(path, { season: caseSeason?.code, ...query });
  const displayModel = decision ? decision.modelStatus : plot?.modelStatus;
  const modelDate = decision ? decision.modelAt : model?.analyzedAt;
  const modelMode = decision ? decision.modelMode : model?.adapterMode;
  const anomalyActions: { status: string; label: string; confirm?: boolean }[] = [];
  if (canWrite && !row.assigneeId && !decision && !visits.length) {
    if (legacyPending && proposer !== actor.id && row.type === "DEFORESTATION_RISK") {
      anomalyActions.push({ status: "RESOLVED_CONFIRMED", label: "ยืนยันผลการบุกรุก", confirm: true });
    } else if (!closed && !legacyPending) {
      if (!item.investigation) anomalyActions.push({ status: "IN_INVESTIGATION", label: "สร้างการตรวจสอบ" });
      anomalyActions.push({ status: "RESOLVED_FALSE_POSITIVE", label: "ปิดเคสที่ไม่พบความผิดปกติ" });
      if (row.type === "DEFORESTATION_RISK") anomalyActions.push({ status: "RESOLVED_CONFIRMED", label: "เสนอผลพบการบุกรุก" });
    } else if (row.status === "RESOLVED_CONFIRMED") {
      anomalyActions.push({ status: "CLOSED", label: "ปิดเคส" });
    }
  }
  const photoLabel = "ดูรูปลงพื้นที่";

  return <div className="work-page case-detail-page">
    <Link className="work-link" href={link("/cases")}>เคสตรวจสอบ</Link>
    <PageHeading title={<>เคส {plot?.code ?? anomalyLabels[row.type]}</>}>
      <Link className="work-link" href={link("/reports", { tab: "audit", entityId: row.id })}>ประวัติเคส</Link>
    </PageHeading>
    <div className="status-group">
      <span>{row.reasonCode === "SENTINEL_2_CHANGE" ? "Sentinel-2 พบการเปลี่ยนแปลง" : anomalyLabels[row.type]}</span>
      <StatusChip kind="case" value={awaiting || legacyPending ? "AWAITING_CONFIRMATION" : row.status} />
      <StatusChip kind="risk" value={data?.assessment?.level ?? row.severity} />
      {plot && <StatusChip kind="eligibility" value={plot.procurementEligibility} prefix="สิทธิ์รับซื้อ" />}
    </div>
    <CaseWorkspace plotId={plot?.id} seasonId={seasonId}
      initial={imagery ? { before: imagery.beforeDate.slice(0, 7), after: imagery.afterDate.slice(0, 7) } : undefined}
      controls={{ id, officers: item.officers, assigneeId: row.assigneeId, canWrite, awaiting, closed, legacyPending, canSendBack,
        canClaim: actor.roles.includes("OFFICER"), canConfirm: canWrite && decision?.createdBy !== actor.id,
        lastVisit: visits[0]?.outcome, eligibility: affectsPlotEligibility(row.type) ? plot?.procurementEligibility : undefined,
        redModel: reviewModelStatus === "RED", existingPair: imagery }}
      evidence={<>
        <section className="work-panel detail-block">
          <SectionHeader title="เหตุที่เปิดเคส" />
          <p>{row.explanationTh}</p>
          <dl className="review-meta"><div><dt>รหัสเคส</dt><dd className="mono ops-id">{row.code}</dd></div><div><dt>เปิดเคส</dt><dd><time className="mono">{dateTime(row.detectedAt)}</time></dd></div>
            <div><dt>ผู้รับผิดชอบ</dt><dd>{row.assigneeId ? names[row.assigneeId] : "ยังไม่มอบหมาย"}</dd></div></dl>
        </section>
        {plot && data ? <>
          <section className="work-panel">
            <SectionHeader title="แผนที่แปลง"><Link className="work-link mono" href={link("/plots/" + plot.id)}>{plot.code}</Link></SectionHeader>
            <PlotOverviewMap id={plot.id} plots={data.neighbours} focus={plot.geometry}
              overlaps={data.overlaps.map((hit) => ({ ...hit, a: plot.id, b: hit.plotId, codeA: plot.code, codeB: hit.plotCode }))}
              href={link("/map", { plot: plot.code })} />
          </section>
          <section className="work-panel detail-block">
            <SectionHeader title="ข้อมูลติดต่อเกษตรกร" />
            <p>{plot.farmer?.name ?? "ไม่มีข้อมูลเกษตรกร"}</p>
            {data.syntheticPhone ? <SyntheticContact phone={data.syntheticPhone} /> : <p className="muted">ไม่มีเบอร์ติดต่อจำลอง</p>}
          </section>
          <section className="work-panel detail-block">
            <SectionHeader title="เหตุผลความเสี่ยง" />
            <PlotRisk assessment={data.assessment} modelStatus={plot.modelStatus} />
          </section>
          <section className="detail-column">
            <div className="work-panel detail-block">
              <SectionHeader title="ธุรกรรมล่าสุด"><Link className="work-link" href={link("/purchasing", { tab: "transactions", plotId: plot.id })}>ดูธุรกรรมแปลง</Link></SectionHeader>
              <p>อัตราขายต่อเพดาน % <strong className="mono">{data.quota?.salesToCapPct == null ? "ไม่มีข้อมูล" : percent(data.quota.salesToCapPct)}</strong></p>
              {data.quota && <p className="muted">ยอดขายสุทธิ {quantity(data.quota.consumedKg)} kg / เพดาน {quantity(data.quota.capKg)} kg</p>}
            </div>
            <ReviewTable label="ธุรกรรมล่าสุด" columns={["รายการ", "วันที่", "น้ำหนัก (kg)", "สถานะ"]}
              empty="ยังไม่มีธุรกรรมของแปลงในฤดูกาลนี้" rows={data.transactions.items.map((txn) => ({ id: txn.id, cells: [
                <Link key="txn" className="work-link mono" href={link("/purchasing", { tab: "transactions", txn: txn.id })}>{txn.code}</Link>,
                <time key="at" className="mono">{dateTime(txn.occurredAt)}</time>, quantity(txn.weightKg),
                <StatusChip key="status" kind="txn" value={txn.effectiveStatus} />,
              ] }))} />
          </section>
        </> : <div className="work-panel"><EmptyState title="เคสนี้ไม่มีแปลงที่เชื่อมโยง" /></div>}
        <EvidenceLinks row={row} season={caseSeason?.code} />
      </>}
      history={<>
        <AnomalyActions key={row.updatedAt.toISOString()} id={id} actions={anomalyActions}
          proposal={legacyPending ? row.confirmationReason : undefined} />
        <section className="work-panel detail-block review-comparison">
          <div>
            <SectionHeader title="ผลโมเดล Forestix" />
            <StatusChip kind="model" value={displayModel} />
            {modelMode === "MOCK" && <ProvenanceBadge value="MOCK" />}
            {modelDate && <p><time className="mono">{dateTime(modelDate)}</time></p>}
            {data?.modelReference && <p><code>{data.modelReference}</code></p>}
            {model?.evidenceId && !decision && <a className="work-link" href={"/api/evidence/" + model.evidenceId}>ดูหลักฐาน Forestix</a>}
          </div>
          <div>
            <SectionHeader title="ผลตัดสินเจ้าหน้าที่" />
            {decision ? <>
              <strong>{outcomeLabels[decision.outcome]}</strong>
              <p>{names[decision.createdBy ?? ""]} · <time className="mono">{dateTime(decision.createdAt)}</time></p>
              {decision.reason && <p className="review-notes">{decision.reason}</p>}
              {decision.confirmedBy && <p>ผู้ยืนยัน {names[decision.confirmedBy]}</p>}
              {decision.closedAt && <p>ปิดเคส <time className="mono">{dateTime(decision.closedAt)}</time></p>}
              {decision.label && <p>ผลเทียบโมเดล <code>{decision.label}</code></p>}
            </> : <p className="muted">ยังไม่มีผลตัดสิน</p>}
          </div>
        </section>
        <section className="work-panel detail-block">
          <SectionHeader title="ประวัติลงพื้นที่" />
          {visits.length ? <ol className="timeline">{visits.map((visit) => <li key={visit.id}>
            <strong>{outcomeLabels[visit.outcome]}</strong>
            <div><time dateTime={visit.visitedOn} className="mono">{dateOnly(visit.visitedOn)}</time> · {names[visit.createdBy ?? ""]}</div>
            <p className="review-notes">{visit.notes}</p>
            {visit.photoType && <a className="work-link" href={"/api/review/photos/" + visit.id}>{photoLabel}</a>}
          </li>)}</ol> : <p className="muted">ยังไม่มีบันทึกลงพื้นที่</p>}
        </section>
      </>} />
  </div>;
}
