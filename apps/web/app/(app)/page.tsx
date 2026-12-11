import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { OverviewActions } from "@/components/monitoring/overview-actions";
import { OverviewMap } from "@/components/monitoring/overview-map";
import { RiskChart, type DistrictRisk } from "@/components/monitoring/risk-chart";
import { PageHeading, SectionHeader } from "@/components/monitoring/ui";
import { analysisRoles } from "@/server/auth/access";
import { pageUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { activeSeason } from "@/server/domain/season";
import { reviewCaseCounts } from "@/server/review/read";
import { overviewData } from "@/server/plots/monitoring";
import { dateTime, quantity, statuses, statusValue, url } from "@/shared/monitoring";

import { caseSeverityLabels } from "@/shared/review";
import { anomalyLabels } from "@/shared/operations";

const auditLabels: Record<string, string> = {
  LOGIN: "เข้าสู่ระบบ", LOGOUT: "ออกจากระบบ",
  RUN_DETECTION: "ตรวจหาความผิดปกติ", DETECT_ANOMALIES: "บันทึกรายการ Anomaly",
  CREATE_PLOT: "ลงทะเบียนแปลง", CREATE_PLOT_VERSION: "บันทึกเวอร์ชันแปลง", UPDATE_PLOT: "แก้ไขแปลง",
  IMPORT_PLOTS: "นำเข้า GeoJSON", REQUEST_PLOT_REVIEW: "ส่งเข้าคิวตรวจ", RESOLVE_ANOMALY: "อัปเดตเคส",
  ANALYSIS_QUEUED: "ส่งงานวิเคราะห์", ANALYSIS_PROCESSING: "เริ่มวิเคราะห์", ANALYSIS_STARTED: "เริ่มวิเคราะห์",
  ANALYSIS_COMPLETED: "วิเคราะห์เสร็จ", ANALYSIS_CANCELLED: "ยกเลิกงานวิเคราะห์", ANALYSIS_FAILED: "วิเคราะห์ไม่สำเร็จ",
  SEED_DEMO_DATA: "เตรียมข้อมูลสาธิต", VALIDATE_PRODUCT: "บันทึกผลตรวจระบบ",
};
export default async function Overview({ searchParams }: { searchParams: Promise<{ season?: string | string[] }> }) {
  const [actor, search] = await Promise.all([pageUser(), searchParams]);
  const db = database();
  const season = await activeSeason(db, actor, search.season);
  const [data, cases] = await Promise.all([
    overviewData(db, actor, season?.id), reviewCaseCounts(db, actor, season?.id),
  ]);
  const href = (path: string, params = {}) => url(path, { season: season?.code, ...params });
  const count = (value: number) => quantity(value, 0);
  const tonnes = (kg: number) => quantity(kg / 1000, 1, true);
  const districtMap = new Map<string, DistrictRisk>();
  const modelCounts = new Map<string, number>();
  for (const plot of data.plots) {
    const row = districtMap.get(plot.district) ?? { district: plot.district, counts: { LOW: 0, MEDIUM: 0, HIGH: 0, INSUFFICIENT_DATA: 0 } };
    const risk = statusValue(plot, "risk") as keyof DistrictRisk["counts"];
    row.counts[risk]++;
    districtMap.set(plot.district, row);
    const model = statusValue(plot, "model");
    modelCounts.set(model, (modelCounts.get(model) ?? 0) + 1);
  }
  const over = data.quotas.reduce((sum, row) => sum + Math.max(0, row.consumedKg - row.capKg), 0);
  const now = Date.now();
  return <div className="overview">
    <PageHeading title="ภาพรวม">
      <OverviewActions canRun={actor.roles.some((role) => analysisRoles.some((allowed) => allowed === role))} seasonId={season?.id} season={season?.code} />
    </PageHeading>
    <div className="overview-kpis">
      <Link className="overview-kpi" href={href("/cases", { type: "MODEL_REVIEW_REQUIRED" })}>
        <span>รอตรวจ</span><strong className="kpi-number">{count(data.review)}</strong>
      </Link>
      <Link className="overview-kpi" href={href("/cases")}>
        <span>เคสเปิด</span><strong className="kpi-number">{count(cases.openCases + cases.openPlotCases)}</strong>
      </Link>
      <div className="overview-kpi">
        <Link href={href("/plots")}><span>แปลงทั้งหมด</span><strong className="kpi-number">{count(data.plots.length)}</strong></Link>
        <ul className="model-counts">{Object.entries(statuses.model).map(([status, [, tone]]) => <li key={status}>
          <Link href={href("/plots", { modelStatus: status })} data-tone={tone}>
            {{ GREEN: "เขียว", AMBER: "เหลือง", RED: "แดง", NO_RESULT: "ข้อมูลไม่พอ" }[status]} <b>{count(modelCounts.get(status) ?? 0)}</b>
          </Link>
        </li>)}</ul>
      </div>
      <Link className="overview-kpi" href={href("/purchasing", { tab: "transactions", type: "PURCHASE" })}>
        <span>รับซื้อสุทธิ</span><strong className="kpi-number">{season ? tonnes(data.receivedKg) : "ไม่มีข้อมูล"} {season && <small>ตัน</small>}</strong>
      </Link>
      <Link className="overview-kpi" href={href("/purchasing", { tab: "quota", filter: "over" })}>
        <span>เกินโควตา</span><strong className="kpi-number">{season ? tonnes(over) : "ไม่มีข้อมูล"} {season && <small>ตัน</small>}</strong>
      </Link>
    </div>
    <div className="overview-grid">
      <OverviewMap key={season?.code} plots={data.plots} season={season?.code} />
      <section className="work-panel priority-panel">
        <SectionHeader title="เคสที่ควรตรวจสอบก่อน"><Link className="work-link" href={href("/cases")}>ดูทั้งหมด</Link></SectionHeader>
        {data.priority.length ? <ul className="priority-list">{data.priority.map((row) => {
          const elapsed = Math.max(0, now - +row.detectedAt);
          const hours = Math.floor(elapsed / 3600000);
          const age = hours >= 24 ? count(Math.floor(hours / 24)) + " วัน" : hours ? count(hours) + " ชม." : count(Math.floor(elapsed / 60000)) + " นาที";
          return <li key={row.id}>
            <div>
              <Link className="work-link" href={href("/cases/" + row.id)}>{row.plotCode ?? anomalyLabels[row.type]}</Link>
              <p>{row.explanationTh}</p>
            </div>
            <div className="priority-meta">
              <span data-tone={row.severity === "CRITICAL" || row.severity === "HIGH" ? "red" : row.severity === "MEDIUM" ? "amber" : "green"}>
                {caseSeverityLabels[row.severity]}
              </span>
              <time title={dateTime(row.detectedAt)} dateTime={row.detectedAt.toISOString()}>{age}</time>
            </div>
          </li>;
        })}</ul> : <EmptyState title="ไม่มีเคสเปิด" />}
      </section>
      <RiskChart rows={[...districtMap.values()].sort((a, b) => a.district.localeCompare(b.district))} />
      <section className="work-panel activity-panel">
        <SectionHeader title="กิจกรรมล่าสุด"><Link className="work-link" href={href("/reports")}>รายงาน</Link></SectionHeader>
        {data.activity.length ? <ul className="activity-list">{data.activity.map((row) => <li key={row.id}>
          <div><span>{auditLabels[row.action] ?? row.action}</span>
            <small>{row.actorId ? data.names[row.actorId] ?? "บัญชีในองค์กร" : "ระบบ"}</small></div>
          <time className="mono" dateTime={row.at.toISOString()}>{dateTime(row.at)}</time>
        </li>)}</ul> : <EmptyState title="ยังไม่มีกิจกรรม" />}
      </section>
    </div>
  </div>;
}
