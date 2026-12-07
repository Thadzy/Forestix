"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, OctagonAlert } from "lucide-react";
import * as echarts from "echarts/core";
import { BarChart, ScatterChart } from "echarts/charts";
import { GridComponent, LegendComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { BalanceRisk } from "@/components/monitoring/balance-risk";
import { KpiStrip, PageHeading, QuotaBar, StatusChip } from "@/components/monitoring/ui";
import { Button } from "@/components/ui/button";
import { dateTime, quantity, statuses, url } from "@/shared/monitoring";
import { anomalyLabels, balanceLevels, movements, optionsOf } from "@/shared/operations";
import type { listBalances } from "@/server/ledger/service";
import type { listQuotas } from "@/server/quota/service";
import type { listAnomalies } from "@/server/anomaly/service";
import { Notice, OpsDialog, OpsTable, Pager, SelectField } from "./ui";

echarts.use([BarChart, ScatterChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer]);
type BalanceList = Awaited<ReturnType<typeof listBalances>>;
type Balance = BalanceList["items"][number];
type Alert = Awaited<ReturnType<typeof listAnomalies>>["items"][number];
type View = { tab: "quota"; quota: Awaited<ReturnType<typeof listQuotas>> }
  | { tab: "balance"; balance: BalanceList; ledger?: Balance; suppliers: Balance[] }
  | { tab: "alerts"; alerts: { items: Alert[]; total: number; limit: number; offset: number } };
type Params = Record<string, string | number | undefined>;

function SupplierChart({ rows }: { rows: Balance[] }) {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!rows.length || !element.current) return;
    const chart = echarts.init(element.current, undefined, { renderer: "canvas" });
    const sorted = [...rows].sort((a, b) => (b.verifiedInKg + b.outKg) - (a.verifiedInKg + a.outKg));
    chart.setOption({
      textStyle: { fontFamily: getComputedStyle(document.body).fontFamily, color: "#334155", fontSize: 12 },
      grid: { top: 35, right: 16, bottom: 35, left: 62 },
      tooltip: { trigger: "axis", renderMode: "richText", valueFormatter: (value: number) => quantity(value) + " kg" },
      legend: { data: ["รับเข้า", "จ่ายออก", "จ่ายเกินสต็อก"] },
      xAxis: { type: "category", data: sorted.map((r) => r.code), axisLabel: { color: "#64748B", hideOverlap: true } },
      yAxis: { type: "value", axisLabel: { color: "#64748B", formatter: (n: number) => quantity(n / 1000) + " t" },
        splitLine: { lineStyle: { color: "#E2E8F0", type: "dashed" } } },
      series: [
        { name: "รับเข้า", type: "bar", data: sorted.map((r) => r.verifiedInKg), itemStyle: { color: "#1F4D3A" } },
        { name: "จ่ายออก", type: "bar", data: sorted.map((r) => r.outKg), itemStyle: { color: "#64748B" } },
        { name: "จ่ายเกินสต็อก", type: "scatter", symbol: "diamond", symbolSize: 10, itemStyle: { color: "#A31F16" },
          data: sorted.flatMap((r) => r.varianceKg > 0 ? [[r.code, r.outKg]] : []) },
      ],
    });
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(element.current);
    return () => { observer.disconnect(); chart.dispose(); };
  }, [rows]);
  if (!rows.length) return null;
  return <section className="work-panel ops-side"><h2 className="font-semibold">ยอดรับเข้าและจ่ายออกรายผู้ถือสต็อก</h2>
    <div className="ops-chart" ref={element} role="img" aria-label="กราฟแท่งเปรียบเทียบยอดรับเข้าและจ่ายออกรายผู้ถือสต็อก จุดรูปข้าวหลามตัดระบุการจ่ายเกินสต็อก" />
  </section>;
}

export function QuotaPageView({ view, season, filters, missing }: { view: View; season?: string; filters: Params; missing?: boolean }) {
  const router = useRouter();
  const link = (patch: Params = {}) => url("/quota", { season, ...filters, ...patch });
  const quotaLink = (plotId: string) => url("/plots/" + plotId, { season });
  const navigation = [["quota", "โควตาแปลง"], ["balance", "Mass balance"], ["alerts", "การแจ้งเตือน"]] as const;
  const pagination = view.tab === "quota" ? view.quota : view.tab === "balance" ? view.balance : view.alerts;
  return <>
    <PageHeading title="โควตา & Mass Balance" description="ติดตามเพดานผลผลิต ยอดรับซื้อ และการเคลื่อนไหวสต็อกตามฤดูกาล" />
    <nav className="ops-tabs" aria-label="โควตาและสมดุลมวล">{navigation.map(([value, label]) =>
      <a key={value} href={url("/quota", { season, tab: value === "quota" ? undefined : value })} aria-current={view.tab === value ? "page" : undefined}>{label}</a>)}</nav>
    <div className="ops-stack">
      {missing && <Notice warning>ไม่พบรายการบัญชีที่เลือก</Notice>}
      {view.tab === "quota" && <>
        <div className="ops-quota-kpis"><KpiStrip items={[
          { label: "โควตาอนุมัติ", value: quantity(view.quota.totals.approvedKg / 1000, 1, true), unit: "t", href: link({ eligibility: "ELIGIBLE", filter: undefined, offset: undefined }) },
          { label: "ยอดขาย", value: quantity(view.quota.totals.salesKg / 1000, 1, true), unit: "t", href: url("/transactions", { season, type: "PURCHASE" }) },
          { label: "โควตาคงเหลือ", value: quantity(view.quota.totals.remainingKg / 1000, 1, true), unit: "t", href: link({ filter: undefined, offset: undefined }) },
          { label: "เกินเพดาน", value: quantity(view.quota.totals.overQuotaPlots, 0), unit: "แปลง", href: link({ filter: "over", offset: undefined }) },
        ]} /></div>
        <form action="/quota" className="ops-filter">
          <input type="hidden" name="season" value={season ?? ""} />
          <label className="ops-field ops-search">ค้นหาแปลง<input className="field" name="q" maxLength={150} placeholder="Plot ID" defaultValue={String(filters.q ?? "")} /></label>
          <SelectField name="eligibility" label="สิทธิ์รับซื้อ" choices={Object.entries(statuses.eligibility).map(([value, [label]]) => ({ value, label }))}
            defaultValue={String(filters.eligibility ?? "")} blank="ทุกสถานะ" />
          <SelectField name="filter" label="เพดานผลผลิต" choices={[{ value: "over", label: "เกินเพดาน" }]} defaultValue={String(filters.filter ?? "")} blank="ทุกแปลง" />
          <Button type="submit" variant="outline">ใช้ตัวกรอง</Button>
        </form>
        <OpsTable label="โควตารับซื้อรายแปลง" manageColumns rows={view.quota.items} columns={[
          { key: "plot", label: "Plot ID", cell: (r) => <a className="work-link mono" href={quotaLink(r.plotId)}>{r.plotCode}</a> },
          { key: "rights", label: "สิทธิ์รับซื้อ", priority: true, cell: (r) => <StatusChip kind="eligibility" value={r.eligibility} /> },
          { key: "area", label: "พื้นที่ (ไร่)", numeric: true, cell: (r) => quantity(r.areaRai) },
          { key: "cap", label: "เพดาน (kg)", numeric: true, cell: (r) => quantity(r.capKg) },
          { key: "approved", label: "อนุมัติ (kg)", numeric: true, cell: (r) => quantity(r.approvedKg) },
          { key: "sales", label: "ยอดขาย (kg)", numeric: true, cell: (r) => quantity(r.salesKg) },
          { key: "returns", label: "คืน / หักยอด (kg)", numeric: true, cell: (r) => quantity(r.returnsKg) },
          { key: "remaining", label: "คงเหลือ (kg)", priority: true, numeric: true, cell: (r) => quantity(r.remainingKg) },
          { key: "pct", label: "ใช้โควตา", priority: true, cell: (r) => <div><QuotaBar value={r.utilizationPct} compact />
            {r.overQuota && <a className="work-link" href={url("/anomalies", { season, type: "YIELD_MISMATCH", plotId: r.plotId })}>เกินเพดาน</a>}</div> },
        ]} />
      </>}
      {view.tab === "balance" && <>
        <form className="ops-filter" action="/quota">
          <input type="hidden" name="season" value={season ?? ""} /><input type="hidden" name="tab" value="balance" />
          <SelectField label="ระดับบัญชี" name="level" choices={optionsOf(balanceLevels)} defaultValue={view.balance.level} />
          <label className="ops-field ops-search">ค้นหาบัญชี<input className="field" name="q" maxLength={150} defaultValue={String(filters.q ?? "")} /></label>
          <Button type="submit" variant="outline">ใช้ตัวกรอง</Button>
        </form>
        <p className="muted">Available = Opening + Verified In − Out − Documented Losses + Valid Adjustments</p>
        <SupplierChart rows={view.suppliers} />
        <OpsTable label="สมดุลมวล" manageColumns rows={view.balance.items} rowHref={(r) => link({ ledger: r.id })} columns={[
          { key: "holder", label: "บัญชี", cell: (r) => <a className="work-link mono" href={link({ ledger: r.id })}>{r.name} {r.code !== r.name && <small>{r.code}</small>}</a> },
          ...([
            ["openingKg", "ยอดเปิด (kg)"], ["verifiedInKg", "รับเข้า (kg)"], ["outKg", "จ่ายออก (kg)"],
            ["lossesKg", "สูญเสีย (kg)"], ["adjustmentsKg", "ปรับยอด (kg)"], ["availableKg", "คงเหลือ (kg)"], ["varianceKg", "จ่ายเกิน (kg)"],
          ] as const).map(([key, label]) => ({ key, label, numeric: true, priority: key === "availableKg" || key === "varianceKg", cell: (r: Balance) => quantity(r[key]) })),
          { key: "status", label: "สถานะ", priority: true, cell: (r) => <span className="status-chip" data-tone={r.varianceKg > 0 ? "red" : "green"}>
            {r.varianceKg > 0 ? <OctagonAlert aria-hidden="true" /> : <CircleCheck aria-hidden="true" />}{r.varianceKg > 0 ? "จ่ายเกินสต็อก" : "สมดุล"}</span> },
          { key: "risk", label: "Risk", cell: (r) => r.risk ? <BalanceRisk risk={r.risk} /> : "—" },
        ]} />
        {view.ledger && <OpsDialog open drawer title={view.ledger.name} description="รายการเคลื่อนไหวและยอดคงเหลือตามเวลา"
          onClose={() => router.replace(link({ ledger: undefined, entry: undefined }), { scroll: false })}>
          <div className="ops-stack">
            {view.balance.level === "LOT" && <a className="work-link" href={url("/trace", { season, lot: view.ledger.id })}>เปิดเส้นทางล็อต →</a>}
            <OpsTable label="รายการเคลื่อนไหวสต็อก" rows={view.ledger.timeline ?? []} columns={[
              { key: "time", label: "เวลา", cell: (r) => <span className="mono" id={r.id}>{dateTime(r.occurredAt)}{filters.entry === r.id && <strong> · หลักฐาน</strong>}</span> },
              { key: "movement", label: "รายการ", priority: true, cell: (r) => r.transactionId
                ? <a className="work-link" href={url("/transactions", { season, txn: r.transactionId })}>{movements[r.movement]}</a> : movements[r.movement] },
              { key: "qty", label: "น้ำหนัก (kg)", numeric: true, priority: true, cell: (r) => quantity(r.quantityKg) },
              { key: "running", label: "คงเหลือ (kg)", numeric: true, priority: true, cell: (r) => quantity(r.runningKg) },
              { key: "reason", label: "เหตุผล", priority: true, cell: (r) => r.reason ?? "—" },
            ]} />
          </div>
        </OpsDialog>}
      </>}
      {view.tab === "alerts" && <OpsTable label="แจ้งเตือนโควตาและสมดุลมวล" rows={view.alerts.items} columns={[
        { key: "type", label: "ประเภท", cell: (r) => <a className="work-link" href={url("/anomalies", { season, case: r.id })}>{anomalyLabels[r.type]} →</a> },
        { key: "severity", label: "ระดับ", priority: true, cell: (r) => <StatusChip kind="risk" value={r.severity} /> },
        { key: "detail", label: "รายละเอียด", priority: true, cell: (r) => r.explanationTh },
        { key: "status", label: "สถานะ", priority: true, cell: (r) => <StatusChip kind="case" value={r.status} /> },
        { key: "time", label: "ตรวจพบ", cell: (r) => <span className="mono">{dateTime(r.detectedAt)}</span> },
      ]} />}
    </div>
    <Pager {...pagination} href={(offset) => link({ offset, ledger: undefined, entry: undefined })} />
  </>;
}
