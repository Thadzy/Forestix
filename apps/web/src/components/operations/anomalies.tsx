"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical, ScanSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, json, message } from "@/components/monitoring/api";
import { KeyValues, PageHeading, StatusChip } from "@/components/monitoring/ui";
import { ProvenanceBadge } from "@/components/provenance-badge";
import { SyntheticContact } from "@/components/synthetic-contact";
import { dateTime, districtLabel, statuses, url } from "@/shared/monitoring";
import { anomalyLabels, type Option } from "@/shared/operations";
import type { listAnomalies } from "@/server/anomaly/service";
import type { Entities, Evidence } from "@/server/anomaly/detectors";
import { Notice, OpsDialog, OpsTable, Pager, SelectField, useActionReady } from "./ui";

type Result = Awaited<ReturnType<typeof listAnomalies>>;
type Row = Result["items"][number];
type Params = Record<string, string | number | undefined>;

function EvidenceLinks({ row, season }: { row: Row; season?: string }) {
  const entities = row.relatedEntities as Entities;
  const links: Record<string, (id: string) => string> = {
    PLOT: (id) => url("/map", { season, plot: id }),
    TRANSACTION: (id) => url("/transactions", { season, txn: id }),
    LOT: (id) => url("/trace", { season, lot: id }),
    LEDGER: (entry) => url("/quota", { season, tab: "balance", level: "LOT", ledger: entities.lotIds?.[0], entry }),
    SVG: (id) => "/api/evidence/" + id,
    QUOTA: () => url("/quota", { season, plotId: row.plotId }),
    FARMER: (id) => url("/data", { season, farmer: id }),
    VEHICLE: (id) => url("/data", { season, tab: "vehicles", id }),
    MODEL_RESULT: () => url("/plots/" + row.plotId, { season }),
    ANALYSIS_JOB: () => url("/plots/" + row.plotId, { season }),
  };
  const labels: Record<string, string> = {
    PLOT: "เปิดแปลงบนแผนที่", TRANSACTION: "เปิดธุรกรรม", LOT: "เปิดเส้นทางล็อต", LEDGER: "เปิดบัญชีสต็อก",
    SVG: "เปิดหลักฐาน Forestix SVG", QUOTA: "เปิดโควตาแปลง", FARMER: "เปิดข้อมูลเกษตรกร", VEHICLE: "เปิดข้อมูลรถขนส่ง",
    MODEL_RESULT: "เปิดผลโมเดล", ANALYSIS_JOB: "เปิดสถานะงานวิเคราะห์",
  };
  const evidence = row.evidence as Evidence[];
  const related = Object.entries({
    PLOT: entities.plotIds, TRANSACTION: entities.transactionIds, LOT: entities.lotIds,
    FARMER: entities.farmerIds, VEHICLE: entities.vehicleIds, SUPPLIER: entities.supplierIds,
  });
  return <>
    <section className="ops-drawer-section"><h3>หลักฐาน</h3>
      {evidence.length ? <ul className="ops-stack">{evidence.map((item, i) => <li key={item.kind + item.id + i}>
        {links[item.kind] ? <a className="work-link" href={links[item.kind](item.id)}>{labels[item.kind]}</a> : <span>{item.kind}</span>}
        <div className="mono muted ops-id">{item.id}</div>
        {item.details && <KeyValues rows={Object.entries(item.details).map(([key, value]) => [key, String(value)])} />}
      </li>)}</ul> : <p className="muted">ยังไม่มีหลักฐานแนบ</p>}
    </section>
    <section className="ops-drawer-section"><h3>รายการที่เกี่ยวข้อง</h3>
      <div className="ops-entities">{related.flatMap(([kind, ids]) => (ids ?? []).map((id) =>
        <a key={kind + id} className="ops-tag work-link mono" title={id}
          href={kind === "SUPPLIER" ? url("/data", { season, tab: "suppliers", id }) : links[kind](id)}>{kind} · {id.slice(0, 8)}</a>))}</div>
    </section>
  </>;
}

function AnomalyDrawer({ row, plotPhone, season, canManage, actorId, onClose, onChange }: {
  row: Row; plotPhone: string | null; season?: string; canManage: boolean; actorId: string; onClose: () => void; onChange: () => void;
}) {
  const [mode, setMode] = useState<"IN_INVESTIGATION" | "RESOLVED_FALSE_POSITIVE" | "RESOLVED_CONFIRMED" | "CLOSED">();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = ["NEW", "TRIAGED", "IN_INVESTIGATION"].includes(row.status);
  const hasProposal = !!row.confirmationProposedBy;
  const mayConfirm = hasProposal && row.confirmationProposedBy !== actorId;
  const actionText = {
    IN_INVESTIGATION: "สร้างการตรวจสอบ",
    RESOLVED_FALSE_POSITIVE: "ปิดเป็น false positive",
    RESOLVED_CONFIRMED: mayConfirm ? "ยืนยันผลจากเจ้าหน้าที่อีกคน" : "เสนอผลตรวจพบการรุกพื้นที่",
    CLOSED: "ปิดเคส",
  };
  return <OpsDialog open drawer title={<span className="mono">{row.code}</span>} description={anomalyLabels[row.type] ?? row.type}
    onClose={busy ? () => undefined : onClose}>
    <div className="ops-stack">
      <div className="status-group"><StatusChip kind="risk" value={row.severity} /><StatusChip kind="case" value={row.status} />
        <ProvenanceBadge value={row.provenance} />{row.experimental && <Experimental />}</div>
      <KeyValues rows={[["Reason code", <code key="reason">{row.reasonCode}</code>], ["ตรวจพบ", dateTime(row.detectedAt)]]} />
      {plotPhone && <KeyValues rows={[["เบอร์ติดต่อ", <SyntheticContact key="phone" phone={plotPhone} />]]} />}
      <p>{row.explanationTh}</p>
      <EvidenceLinks row={row} season={season} />
      {row.investigationId && <a className="work-link" href={url("/review", { season, case: row.id, investigation: row.investigationId })}>เปิดการตรวจสอบ</a>}
      {open && hasProposal && <Notice warning>รอเจ้าหน้าที่อีกคนยืนยัน · {row.confirmationReason}</Notice>}
      {open && mayConfirm && canManage && <a className="work-link" href={url("/review/" + row.id, { season })}>เปิดเคสในคิวตรวจสอบ</a>}
      {canManage && row.status === "RESOLVED_CONFIRMED" && <Button variant="outline" onClick={() => setMode("CLOSED")}>ปิดเคส</Button>}
      {canManage && open && <div className="ops-actions">
        {!hasProposal && !row.investigationId && <Button onClick={() => { setMode("IN_INVESTIGATION"); setError(""); }}>สร้างการตรวจสอบ</Button>}
        {!hasProposal && <Button variant="outline" onClick={() => { setMode("RESOLVED_FALSE_POSITIVE"); setError(""); }}>ปิดเป็น false positive</Button>}
        {row.type === "DEFORESTATION_RISK" && (!hasProposal || mayConfirm) &&
          <Button variant="outline" onClick={() => { setMode("RESOLVED_CONFIRMED"); setError(""); }}>{actionText.RESOLVED_CONFIRMED}</Button>}
      </div>}
      {error && <Notice warning>{error}</Notice>}
      {mode && <form className="ops-stack ops-drawer-section" onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const reason = new FormData(e.currentTarget).get("reason");
        setBusy(true); setError("");
        try {
          await api("/api/anomalies/" + row.id, json("PATCH", { status: mode, reason, confirm: mode === "RESOLVED_CONFIRMED" && mayConfirm }));
          setMode(undefined); onChange();
        } catch (err) { setError(message(err)); }
        finally { setBusy(false); }
      }}>
        <p>{actionText[mode]}</p>
        <label className="ops-field">เหตุผล<textarea name="reason" className="field h-auto min-h-20" minLength={3} maxLength={2000} required /></label>
        <div className="ops-actions"><Button variant="outline" type="button" disabled={busy} onClick={() => setMode(undefined)}>กลับ</Button>
          <Button type="submit" disabled={busy}>{mode === "IN_INVESTIGATION" || mode === "RESOLVED_FALSE_POSITIVE"
            ? "ยืนยัน" + actionText[mode] : actionText[mode]}</Button></div>
      </form>}
    </div>
  </OpsDialog>;
}

function Experimental() {
  return <span className="ops-tag ops-experimental mono whitespace-nowrap"><FlaskConical size={12} aria-hidden="true" /> EXPERIMENTAL</span>;
}

export function Anomalies({ data, selected, plotPhone, filters, season, selectedSeason, seasonId, seasons, districts, canManage, actorId, missing }: {
  data: Result; selected?: Row; plotPhone: string | null; filters: Params; season?: string; selectedSeason?: string; seasonId?: string; seasons: Option[]; districts: string[];
  canManage: boolean; actorId: string; missing: boolean;
}) {
  const router = useRouter();
  const actionReady = useActionReady();
  const [state, setState] = useState<{ message: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  const [mobileFilters, setMobileFilters] = useState(false);
  const link = (patch: Params = {}) => url("/anomalies", { season, ...filters, ...patch });
  const cases = Object.entries(anomalyLabels).filter(([key]) => key !== "MODEL_REVIEW_REQUIRED");
  const total = Object.values(data.counts).reduce((sum, count) => sum + count, 0);
  return <>
    <PageHeading title="ศูนย์ Anomaly">
      {canManage && <Button variant="outline" disabled={!actionReady || busy} onClick={async () => {
        setBusy(true); setState(undefined);
        try {
          const result = await api<{ detected: number; created: number }>("/api/anomalies/run", json("POST", { seasonId }));
          setState({ message: `ตรวจพบ ${result.detected} สัญญาณ เพิ่ม ${result.created} เคส` });
          router.refresh();
        } catch (error) { setState({ message: message(error), error: true }); }
        finally { setBusy(false); }
      }}><ScanSearch />{busy ? "กำลังตรวจ…" : "รันการตรวจจับ"}</Button>}
    </PageHeading>
    {state && <div className="mb-3"><Notice warning={state.error}>{state.message}</Notice></div>}
    {missing && <div className="mb-3"><Notice warning>ไม่พบเคสที่เลือก</Notice></div>}
    <div className="ops-split">
      <aside className="work-panel ops-side ops-anomaly-filters">
        <Button variant="outline" className="ops-mobile-filter-toggle" aria-expanded={mobileFilters} aria-controls="anomaly-filters"
          onClick={() => setMobileFilters(!mobileFilters)}>ตัวกรอง Anomaly · {total} เคส</Button>
        <div id="anomaly-filters" data-open={mobileFilters} className="ops-stack ops-anomaly-filter-options">
        <h2 className="font-semibold">ประเภท Anomaly</h2>
        <nav className="ops-type-filters" aria-label="ประเภท Anomaly">
          {[["", "ทุกประเภท", total], ...cases.map(([key, label]) => [key, label, data.counts[key] ?? 0] as const)].map(([value, label, count]) =>
            <a key={value} href={link({ type: value || undefined, offset: undefined })} aria-current={(filters.type ?? "") === value ? "page" : undefined}>
              <span>{label}</span> <span className="mono muted">{count}</span>
            </a>)}
        </nav>
        <form action="/anomalies" className="ops-stack">
          {["type", "plotId"].map((key) => filters[key] && <input type="hidden" name={key} key={key} value={filters[key]} />)}
          <label className="ops-field">ค้นหาเคส<input className="field" name="q" maxLength={150} defaultValue={filters.q} placeholder="Case ID หรือ Reason code" /></label>
          <SelectField label="ระดับ" name="severity" choices={Object.entries(statuses.risk).filter(([value]) => value !== "INSUFFICIENT_DATA")
            .map(([value, [label]]) => ({ value, label }))} blank="ทุกระดับ" defaultValue={String(filters.severity ?? "")} />
          <SelectField label="สถานะ" name="status" choices={Object.entries(statuses.case).map(([value, [label]]) => ({ value, label }))}
            blank="ทุกสถานะ" defaultValue={String(filters.status ?? "")} />
          <SelectField label="ฤดูกาล" name="season" choices={seasons} defaultValue={season} />
          <SelectField label="อำเภอ" name="district" choices={districts.map((value) => ({ value, label: districtLabel(value) }))} blank="ทุกอำเภอ" defaultValue={String(filters.district ?? "")} />
          <div className="ops-actions"><Button variant="outline" type="submit">ใช้ตัวกรอง</Button>
            <a className="work-link" href={url("/anomalies", { season })}>ล้างตัวกรอง</a></div>
        </form>
        </div>
      </aside>
      <div className="min-w-0">
        <OpsTable label="รายการ Anomaly" manageColumns rows={data.items} rowHref={(r) => link({ case: r.id })} columns={[
          { key: "type", label: "ประเภท / Case ID", cell: (r) => <div><a className="work-link" href={link({ case: r.id })}>{anomalyLabels[r.type]}</a>
            <small className="mono muted block" title={r.code}>{r.code.slice(0, 13)}</small>
            <small className="mono muted block whitespace-nowrap">{dateTime(r.detectedAt)}</small>{r.experimental && <Experimental />}</div> },
          { key: "severity", label: "ระดับ", priority: true, cell: (r) => <StatusChip kind="risk" value={r.severity} /> },
          { key: "description", label: "คำอธิบาย", priority: true, cell: (r) => <div>
            <code className="ops-reason" title={r.reasonCode}>{r.reasonCode}</code>
            <span className="ops-ellipsis" title={r.explanationTh}>{r.explanationTh}</span>
          </div> },
          { key: "entities", label: "รายการเกี่ยวข้อง", cell: (r) => {
            const rel = r.relatedEntities as Entities;
            return <div className="ops-entities">{r.plotCode && <span className="ops-tag mono">{r.plotCode}</span>}
              {!!rel.transactionIds?.length && <span className="ops-tag">{rel.transactionIds.length} ธุรกรรม</span>}
              {!!rel.lotIds?.length && <span className="ops-tag">{rel.lotIds.length} ล็อต</span>}
              {!!rel.farmerIds?.length && <span className="ops-tag">{rel.farmerIds.length} เกษตรกร</span>}
              {!!rel.vehicleIds?.length && <span className="ops-tag">{rel.vehicleIds.length} รถ</span>}</div>;
          } },
          { key: "status", label: "สถานะ", priority: true, cell: (r) => <StatusChip kind="case" value={r.status} /> },
          { key: "case", label: "การตรวจสอบ", cell: (r) => r.investigationId
            ? <a className="work-link" href={url("/review", { season, case: r.id, investigation: r.investigationId })}>เปิด</a> : "—" },
        ]} />
        <Pager {...data} href={(offset) => link({ offset })} />
      </div>
    </div>
    {selected && <AnomalyDrawer key={selected.id} row={selected} plotPhone={plotPhone} season={selectedSeason} actorId={actorId}
      canManage={canManage} onClose={() => router.replace(link(), { scroll: false })} onChange={() => window.location.reload()} />}
  </>;
}
