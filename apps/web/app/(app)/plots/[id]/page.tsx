import { ScanLine, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { EmptyState } from "@/components/empty-state";
import { LandDocumentsSection } from "@/components/land-documents/section";
import { ProvenanceBadge } from "@/components/provenance-badge";
import { SyntheticContact } from "@/components/synthetic-contact";
import { DetailActions, PlotMore, PlotOverviewMap, PlotTabs, type DetailTab } from "@/components/monitoring/plot-detail-interactions";
import { PlotRisk } from "@/components/monitoring/plot-risk";
import { KeyValues, PageHeading, QuotaBar, SectionHeader, StatusChip } from "@/components/monitoring/ui";
import { analysisRoles, hasRole, operatorRoles } from "@/server/auth/access";
import { pageUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { activeSeason } from "@/server/domain/season";
import { RequestError } from "@/server/http";
import { listLandDocuments } from "@/server/land-documents/service";
import { detailedPlot, mapPlot } from "@/server/plots/monitoring";
import { dateTime, districtLabel, outsideNanWarning, percent, quantity, url } from "@/shared/monitoring";
import { dateOnly } from "@/shared/dates";

type Detail = Awaited<ReturnType<typeof detailedPlot>>;
const modelClasses: Record<string, string> = { FOREST: "ป่า", NON_FOREST: "พื้นที่ไม่ใช่ป่า", UNKNOWN: "จำแนกไม่ได้" };
const signals: Record<string, string> = { optical: "Optical", radar: "Radar" };
const delta = (value: number | null) => value == null ? "–" : (value > 0 ? "+" : "") + quantity(value, 3, true);
const probability = (value: number | null) => value == null ? null : value * 100;
const kg = (value: number | string | null | undefined) => value == null ? "–" : quantity(value) + " kg";
const yes = (value: boolean | null) => value == null ? "–" : value ? "ใช่" : "ไม่ใช่";

function ModelBlock({ data, canAnalyze }: { data: Detail; canAnalyze: boolean }) {
  const model = data.models[0];
  const confidence = probability(model?.modAConf ?? null);
  return <section className="work-panel detail-block" id="model">
    <SectionHeader title="ผลโมเดล Forestix">{model?.adapterMode === "MOCK" && <ProvenanceBadge value="MOCK" />}</SectionHeader>
    {data.modelReference && <KeyValues rows={[["Forestix ref", <code key="ref">{data.modelReference}</code>]]} />}
    {data.plot.stale && <p className="work-warning"><TriangleAlert size={16} />ผลวิเคราะห์อาจไม่ตรง · ขอบแปลงถูกแก้หลังวิเคราะห์</p>}
    {!model?.modelStatus ? <EmptyState icon={ScanLine} title="ยังไม่มีผลวิเคราะห์" body="สถานะเป็น ข้อมูลไม่พอ"
      action={canAnalyze && <a href={"#analysis-" + data.plot.id} className="work-link">ไปที่งานวิเคราะห์</a>} /> :
      <>
        <KeyValues rows={[
          ["สถานะโมเดล", <StatusChip key="model" kind="model" value={model.modelStatus} />],
          ["ผลจำแนก", model.modAClass ? modelClasses[model.modAClass] ?? model.modAClass : null],
          ["ความมั่นใจ", <div key="confidence" className="confidence-meter"><div className="quota-track" aria-hidden="true"><span style={{ width: (confidence ?? 0) + "%" }} /></div><code>{percent(confidence)}</code></div>],
          ["โอกาสเป็นป่า", <code key="forest">{percent(probability(model.modAProbForest))}</code>],
          ["Pure pixels", <code key="pixels">{quantity(model.purePixels, 0)}</code>],
          ["แปลงขนาดเล็ก", yes(model.isSmallPlot)], ["วันที่พบการเปลี่ยนแปลง", model.breakDate && <time key="break" dateTime={model.breakDate}>{dateOnly(model.breakDate)}</time>],
          ["ΔNDVI · ΔNBR · ΔVH", <code key="delta">{[model.dndvi, model.dnbr, model.dvh].map(delta).join(" · ")}</code>],
          ["เซนเซอร์ที่พบสัญญาณ", model.triggerSensor && (signals[model.triggerSensor] ?? model.triggerSensor)],
          ["สัญญาณต่อเนื่อง", model.persistencePassed == null ? null : model.persistencePassed ? "ผ่าน" : "ไม่ผ่าน"],
          ["โหมด / รุ่นโมเดล", <code key="version">{model.adapterMode} · {model.modelVersion}</code>],
          ["วิเคราะห์ล่าสุด", <time key="analyzed" className="mono">{dateTime(model.analyzedAt)}</time>],
        ]} />
      </>}
  </section>;
}

function QuotaBlock({ quota, season }: { quota?: Detail["quota"]; season?: string }) {
  return <section className="work-panel detail-block" id="quota">
    <SectionHeader title="ผลผลิตและโควตา">{season && <small className="mono">{season}</small>}</SectionHeader>
    {quota ? <>
      <KeyValues rows={[
        ["เพดานผลผลิต", <code key="cap">{kg(quota.capKg)}</code>], ["โควตาอนุมัติ", <code key="approved">{kg(quota.approvedKg)}</code>],
        ["ยอดขายสะสม", <code key="sales">{kg(quota.salesKg)}</code>], ["คืน / ยกเลิก", <code key="returns">{kg(quota.returnsKg)}</code>],
        ["ยอดขายสุทธิ", <code key="net">{kg(quota.consumedKg)}</code>], ["คงเหลือ", <code key="balance">{kg(quota.remainingKg)}</code>],
      ]} />
      <div>อัตราขายต่อเพดาน %<QuotaBar value={quota.salesToCapPct} /></div>
      {quota.eligibilityLabel && <p className="muted"><StatusChip kind="eligibility" value="PENDING_REVIEW" /> {quota.eligibilityLabel}</p>}
      {quota.overQuota && <p className="work-warning"><TriangleAlert size={16} />ยอดขายสุทธิเกินเพดานผลผลิต {kg(quota.consumedKg - quota.capKg)}</p>}
    </> : <EmptyState title="ยังไม่มีโควตาสำหรับฤดูกาลนี้" />}
  </section>;
}

function History({ data }: { data: Detail }) {
  return <div className="plot-history">
    <h3>ผลวิเคราะห์ย้อนหลัง</h3>
    {data.models.length ? <div className="inline-table"><table><thead><tr><th>วิเคราะห์เมื่อ</th><th>Model</th><th>โหมด / รุ่น</th><th>หลักฐาน</th></tr></thead>
      <tbody>{data.models.map((row) => <tr key={row.id}><td className="mono">{dateTime(row.analyzedAt)}</td>
        <td><StatusChip kind="model" value={row.modelStatus} /></td><td className="mono">{row.adapterMode} · {row.modelVersion}</td>
        <td>{row.evidenceId ? <a className="work-link" href={"/api/evidence/" + row.evidenceId} download={data.plot.code + "-evidence.svg"}>ดาวน์โหลด SVG</a> : "–"}</td></tr>)}</tbody></table></div>
      : <p className="muted">ยังไม่มีประวัติผลวิเคราะห์</p>}
    <h3>เวอร์ชันแปลง</h3>
    {data.history.length ? <ol className="timeline">
      {data.history.map((row, index) => {
        const actor = row.changedBy ? data.actors[row.changedBy] : undefined;
        const fields = row.attributes as Record<string, unknown>;
        const previous = data.history[index + 1]?.attributes as Record<string, unknown> | undefined;
        const keys = { code: "Plot ID", district: "อำเภอ", farmerId: "รหัสเกษตรกร", areaRai: "พื้นที่ (ไร่)", name: "ชื่อแปลง" };
        const changed = Object.entries(keys).filter(([key]) => fields[key] != null && fields[key] !== previous?.[key]);
        return <li key={row.id}><span className="mono">{dateTime(row.createdAt)}</span><strong>เวอร์ชัน {row.version} · {actor ?? "ระบบ"}</strong><p>{row.reason}</p>
          <details><summary>ดูรายละเอียดการเปลี่ยนแปลง</summary>
            {fields.geometryChanged !== false && <p>{row.version === 1 ? "ลงทะเบียนขอบแปลง" : "แก้ขอบแปลง"}</p>}
            <ul>{changed.map(([key, label]) => <li key={key}>{label} <code>{String(previous?.[key] ?? "–")} → {String(fields[key])}</code></li>)}</ul>
          </details></li>;
      })}
    </ol> : <p className="muted">ยังไม่มีเวอร์ชันแปลง</p>}
    <h3>ผลตรวจของเจ้าหน้าที่</h3>
    {data.decisions.length ? <ol className="timeline">
      {data.decisions.map((row) => <li key={row.id}><span className="mono">{dateTime(row.createdAt)}</span>
        <strong>{data.actors[row.decidedBy] ?? "เจ้าหน้าที่"} · <StatusChip kind="final" value={row.status} /></strong><p>{row.reason}</p>
        {row.approvedAt && <small>อนุมัติเมื่อ <code>{dateTime(row.approvedAt)}</code>{row.approvedBy && data.actors[row.approvedBy] ? " · " + data.actors[row.approvedBy] : ""}</small>}</li>)}
    </ol> : <p className="muted">ยังไม่มีผลตรวจของเจ้าหน้าที่</p>}
  </div>;
}

export default async function PlotPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [actor, { id }, search] = await Promise.all([pageUser(), params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound();
  const db = database();
  const season = await activeSeason(db, actor, search.season);
  let data: Detail;
  try { data = await detailedPlot(db, actor, id, season?.id); }
  catch (error) { if (error instanceof RequestError && error.status === 404) notFound(); throw error; }
  const { plot, assessment } = data;
  const documents = await listLandDocuments(db, actor, id);
  const mapped = mapPlot(plot);
  const href = (path: string, values = {}) => url(path, { season: season?.code, ...values });
  const tab: DetailTab = search.tab === "imagery" || search.tab === "history" ? search.tab : "evidence";
  const analysis = actor.roles.some((role) => analysisRoles.some((allowed) => allowed === role));
  const registration = data.history.find((row) => row.version === 1)?.attributes as { name?: string; seasonId?: string } | undefined;
  return <div className="plot-detail">
    <Link href={href("/plots")} className="breadcrumb work-link">กลับไปทะเบียนแปลง</Link>
    <PageHeading title={<span className="mono">{plot.code}</span>} description={registration?.name}>
      <DetailActions id={id} seasonId={season?.id} initialJob={data.job} cutoffDate={data.cutoffDate} enabled={analysis} short={!plot.modelStatus} />
      <PlotMore href={href("/map", { plot: plot.code })} code={plot.code} geometry={plot.geometry} />
    </PageHeading>
    {data.outsideNan && <p className="work-warning"><TriangleAlert size={16} />{outsideNanWarning}</p>}
    <div className="detail-status">
      <div className="status-group">
        <StatusChip kind="model" value={plot.modelStatus} prefix="ผลโมเดล" /><StatusChip kind="final" value={plot.finalVerifiedStatus} prefix="ผลตรวจแปลง" />
        <StatusChip kind="eligibility" value={plot.procurementEligibility} prefix="สิทธิ์รับซื้อ" /><StatusChip kind="risk" value={assessment?.level ?? plot.risk?.level} />
      </div>
    </div>
    <div className="detail-grid">
      <div className="detail-column">
        <section className="work-panel"><SectionHeader title="ขอบเขตและแปลงข้างเคียง" /><PlotOverviewMap id={id} plots={data.neighbours} focus={plot.geometry}
          overlaps={data.overlaps.map((hit) => ({ ...hit, a: id, b: hit.plotId, codeA: plot.code, codeB: hit.plotCode }))}
          href={href("/map", { plot: plot.code })} /></section>
        <PlotTabs key={data.models[0]?.id ?? id} tab={tab} geometry={plot.geometry} evidenceId={data.models[0]?.evidenceId}
          history={<History data={data} />} code={plot.code} id={id} seasonId={season?.id} canRefresh={analysis} />
        <section className="work-panel detail-block">
          <SectionHeader title="ธุรกรรมล่าสุด"><Link className="work-link" href={href("/purchasing", { tab: "transactions", plotId: id })}>ดูทั้งหมด</Link></SectionHeader>
          {data.transactions.total ? <div className="inline-table"><table><thead><tr><th>รายการ</th><th>วันที่</th><th className="numeric">น้ำหนัก (kg)</th><th>สถานะ</th></tr></thead>
            <tbody>{data.transactions.items.map((row) => <tr key={row.id}><td><Link className="work-link mono" href={href("/purchasing", { tab: "transactions", txn: row.id })}>{row.code}</Link></td>
              <td className="mono">{dateTime(row.occurredAt)}</td><td className="numeric mono">{quantity(row.weightKg)}</td>
              <td><StatusChip kind="txn" value={row.effectiveStatus} /></td></tr>)}</tbody></table></div> : <p className="muted">ยังไม่มีธุรกรรมของแปลงในฤดูกาลนี้</p>}
        </section>
        <section className="work-panel detail-block">
          <SectionHeader title="เคสตรวจสอบ"><Link className="work-link" href={href("/cases", { plotId: id })}>ดูทั้งหมด</Link></SectionHeader>
          {data.cases.total || data.review.total ? <ul className="linked-cases">
            {[...data.cases.items, ...data.review.items].map((row) => <li key={row.id}>
              <div><Link className="work-link mono" title={row.code} href={href("/cases/" + row.id)}>{row.code.slice(0, 13)}</Link>
                <StatusChip kind="case" value={row.status} /></div><p>{row.explanationTh}</p>
            </li>)}
          </ul> : <p className="muted">ยังไม่มีเคสที่เชื่อมกับแปลงนี้</p>}
        </section>
      </div>
      <div className="detail-column">
        <section className="work-panel detail-block">
          <SectionHeader title="ข้อมูลแปลง" />
          <KeyValues rows={[
            ["Plot ID", <code key="id">{plot.code}</code>],
            ["เกษตรกร", plot.farmer ? <Link className="work-link" key="farmer" href={href("/data", { farmer: plot.farmer.id })}>{plot.farmer.name} <code>{plot.farmer.code}</code></Link> : null],
            ["เบอร์ติดต่อ", data.syntheticPhone && <SyntheticContact phone={data.syntheticPhone} />],
            ["อำเภอ", districtLabel(plot.district, data.outsideNan)],
            ["พิกัดจุดกึ่งกลาง", <code key="center">{mapped.centroid[1].toFixed(5)}, {mapped.centroid[0].toFixed(5)}</code>],
            ["พื้นที่", <code key="area">{quantity(plot.areaRai)} ไร่</code>],
            ["วันตัดรอบนโยบาย", <time key="cutoff" dateTime={data.cutoffDate}>{dateOnly(data.cutoffDate)}</time>],
            ["แหล่งข้อมูล", <ProvenanceBadge key="source" value={plot.provenance} />],
          ]} />
        </section>
        <ModelBlock data={data} canAnalyze={analysis} /><QuotaBlock quota={data.quota} season={season?.code} />
        <section className="work-panel detail-block" id="risk">
          <SectionHeader title="ความเสี่ยง" />
          {assessment && <p className="muted">กฎทดลอง · รุ่น {assessment.rulesVersion} · {dateTime(assessment.analyzedAt)}</p>}
          <PlotRisk assessment={assessment} modelStatus={plot.modelStatus} reference={(row) => {
              const [kind, ref] = row.evidence_ref.split(":");
              const link = kind.toLowerCase() === "model" ? "#model" : kind.toLowerCase() === "quota" ? "#quota"
                : kind === "PLOT" || kind === "plot" ? href("/map", { plot: ref }) : href("/cases", { plotId: id });
              return <Link className="work-link" href={link}>ดูข้อมูลอ้างอิง</Link>;
          }} />
        </section>
      </div>
    </div>
    <LandDocumentsSection documents={documents} showStaffFields canReview={hasRole(actor, operatorRoles)} />
  </div>;
}
