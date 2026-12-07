import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { OverviewActions } from "@/components/monitoring/overview-actions";
import { OverviewMap } from "@/components/monitoring/overview-map";
import { RiskChart, type DistrictRisk } from "@/components/monitoring/risk-chart";
import { KpiStrip, PageHeading, SectionHeader, StatusChip } from "@/components/monitoring/ui";
import { analysisRoles } from "@/server/auth/access";
import { pageUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { activeSeason } from "@/server/domain/season";
import { overviewData } from "@/server/plots/monitoring";
import { dateTime, quantity, statuses, statusValue, url } from "@/shared/monitoring";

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
  const data = await overviewData(db, actor, season?.id);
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
  const pending = data.quotas.filter((row) => row.eligibility === "PENDING_REVIEW").length;
  const now = Date.now();
  return <div className="overview">
    <PageHeading title={<>ภาพรวม{season && <> · ฤดูกาล <span>{season.name}</span></>}</>} description="ติดตามแปลงรับซื้อ ความเสี่ยง และรายการที่ต้องตรวจสอบ">
      <OverviewActions canRun={actor.roles.some((role) => analysisRoles.some((allowed) => allowed === role))} seasonId={season?.id} season={season?.code} />
    </PageHeading>
    <KpiStrip items={[
      { label: "แปลงทั้งหมด", value: count(data.plots.length), unit: "แปลง", href: href("/plots") },
      ...Object.entries(statuses.model).map(([status, [label]]) => ({
        label, kind: "model" as const, status, value: count(modelCounts.get(status) ?? 0), unit: "แปลง", href: href("/plots", { model_status: status }),
      })),
      { label: "รับซื้อสุทธิ", value: season ? tonnes(data.receivedKg) : "—", unit: "t", href: href("/transactions", { type: "PURCHASE" }) },
      { label: "เกินโควตา", value: season ? tonnes(over) : "—", unit: "t", href: href("/quota", { filter: "over" }) },
      { label: "Anomaly", value: count(data.anomalies), unit: "รายการ", href: href("/anomalies") },
      { label: "รอตรวจ", value: count(data.review), unit: "รายการ", href: href("/review", { filter: "open" }) },
      { label: "รอยืนยันสิทธิ์", value: season ? count(pending) : "—", unit: "แปลง", href: href("/quota", { eligibility: "PENDING_REVIEW" }) },
    ]} />
    <div className="overview-grid">
      <OverviewMap plots={data.plots} season={season?.code} />
      <section className="work-panel priority-panel">
        <SectionHeader title="เคสที่ควรตรวจสอบก่อน"><Link className="work-link" href={href("/anomalies", { filter: "open" })}>ดูทั้งหมด <ArrowRight size={14} /></Link></SectionHeader>
        {data.priority.length ? <div className="inline-table"><table className="priority-table">
          <thead><tr><th>ความรุนแรง</th><th>เคส / แปลง</th><th>เหตุผล</th><th>อายุเคส</th></tr></thead>
          <tbody>{data.priority.map((row) => {
            const elapsed = Math.max(0, now - +row.detectedAt);
            const hours = Math.floor(elapsed / 3600000);
            const age = hours >= 24 ? count(Math.floor(hours / 24)) + " วัน" : hours ? count(hours) + " ชม." : count(Math.floor(elapsed / 60000)) + " นาที";
            return <tr key={row.id}>
              <td><StatusChip kind="risk" value={row.severity} /></td>
              <td><Link className="work-link mono priority-id" title={row.code} href={href("/anomalies", { case: row.id })}>{row.code.slice(0, 12)}</Link>
                <div className="priority-identity">
                  {row.plotId && <Link className="work-link mono" href={href("/plots/" + row.plotId)}>{row.plotCode}</Link>}
                  <small className="priority-assignee" title={row.assigneeId ? data.names[row.assigneeId] : undefined}>
                    {row.assigneeId ? data.names[row.assigneeId] ?? "บัญชีในองค์กร" : "ไม่มอบหมาย"}
                  </small>
                </div></td>
              <td><div className="priority-reason" title={row.explanationTh}>{row.explanationTh}</div></td><td className="mono" title={dateTime(row.detectedAt)}>{age}</td>
            </tr>;
          })}</tbody>
        </table></div> : <EmptyState title="ไม่มีเคสที่เปิดอยู่" />}
      </section>
      <RiskChart rows={[...districtMap.values()].sort((a, b) => a.district.localeCompare(b.district))} />
      <section className="work-panel activity-panel">
        <SectionHeader title="กิจกรรมล่าสุด"><Link className="work-link" href={href("/reports")}>รายงาน &amp; Audit <ArrowRight size={14} /></Link></SectionHeader>
        {data.activity.length ? <ul className="activity-list">{data.activity.map((row) => <li key={row.id}>
          <div><span>{auditLabels[row.action] ?? row.action}</span>
            <small>{row.actorId ? data.names[row.actorId] ?? "บัญชีในองค์กร" : "ระบบ"}</small></div>
          <time className="mono" dateTime={row.at.toISOString()}>{dateTime(row.at)}</time>
        </li>)}</ul> : <EmptyState title="ยังไม่มีกิจกรรม" />}
      </section>
    </div>
  </div>;
}
