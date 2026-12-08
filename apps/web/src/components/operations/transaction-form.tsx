"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { api, json, message } from "@/components/monitoring/api";
import { StatusChip } from "@/components/monitoring/ui";
import { quantity, statusFor } from "@/shared/monitoring";
import { txnTypes } from "@/shared/operations";
import type { TransactionOptions } from "@/server/transactions/ops-options";
import { Notice, OpsDialog, SelectField } from "./ui";

type Type = "PURCHASE" | "TRANSFER" | "INTAKE";
type Preview = { warnings: { code: string; message: string; kg?: number }[]; blocked: boolean };
const entries = (values: { id: string; code: string; name?: string }[]) => values.map((r) => ({
  value: r.id, label: r.name ? r.code + " · " + r.name : r.code,
}));

export function TransactionForm({ options, season: initialSeason, intakeOnly, onClose, onCreated }: {
  options: TransactionOptions; season?: string; intakeOnly?: boolean; onClose: () => void; onCreated: (id: string) => void;
}) {
  const types: Type[] = (["PURCHASE", "TRANSFER", "INTAKE"] as const).filter((type) =>
    (!intakeOnly || type === "INTAKE") && options.suppliers.some((r) => canSupply(r, type)));
  const [fields, setFields] = useState<Record<string, string>>(() => {
    const current = options.seasons.find((row) => row.code === initialSeason) ?? options.seasons[0];
    return { type: types[0] ?? "INTAKE", seasonId: current?.id ?? "",
      occurredAt: current ? current.startsOn + "T09:00" : "", supplierId: suppliersFor(types[0] ?? "INTAKE")[0]?.id ?? "" };
  });
  const [plotSearch, setPlotSearch] = useState("");
  const [ack, setAck] = useState(false);
  const [preview, setPreview] = useState<{ key: string; data?: Preview; error?: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function canSupply(s: TransactionOptions["suppliers"][number], type: Type) {
    return type === "PURCHASE" ? s.type === "COLLECTOR" && s.purchase
      : type === "TRANSFER" ? s.type !== "FACTORY" && s.transfer : s.type === "FACTORY" && s.intake;
  }
  function suppliersFor(type: Type) { return options.suppliers.filter((r) => canSupply(r, type)); }
  const type = fields.type as Type;
  const purchase = type === "PURCHASE";
  const transfer = type === "TRANSFER";
  const intake = type === "INTAKE";
  const currentSeason = options.seasons.find((r) => r.id === fields.seasonId);
  const plots = options.plots.filter((r) => r.supplierId === fields.supplierId && (r.id === fields.sourcePlotId || r.code.toLowerCase().includes(plotSearch.toLowerCase())));
  const selectedPlot = plots.find((r) => r.id === fields.sourcePlotId);
  const ownLots = options.lots.filter((r) => r.seasonId === fields.seasonId && r.holderId === fields.supplierId);
  const peerLots = options.lots.filter((r) => r.seasonId === fields.seasonId && r.holderId === fields.counterpartyId && r.id !== fields.lotId);
  const value = (key: string) => fields[key] ?? "";
  const change = (key: string, text: string) => {
    setAck(false);
    setError("");
    setFields((prior) => {
      const next = { ...prior, [key]: text };
      if (key === "type" || key === "supplierId" || key === "seasonId") {
        Object.assign(next, { sourcePlotId: "", lotId: "", sourceLotId: "", targetLotId: "", counterpartyId: "" });
      }
      if (key === "type") next.supplierId = suppliersFor(text as Type)[0]?.id ?? "";
      if (key === "seasonId") next.occurredAt = (options.seasons.find((r) => r.id === text)?.startsOn ?? "") + "T09:00";
      if (key === "counterpartyId") Object.assign(next, { sourceLotId: "", targetLotId: "" });
      return next;
    });
  };
  const ready = !!fields.seasonId && !!fields.supplierId && !!fields.occurredAt && Number(fields.weightKg) > 0
    && (!transfer || !!fields.counterpartyId && !!fields.lotId);
  const key = ready ? JSON.stringify({
    type, seasonId: fields.seasonId, supplierId: fields.supplierId, occurredAt: fields.occurredAt + ":00+07:00",
    weightKg: Number(fields.weightKg), moisturePct: value("moisturePct") ? Number(fields.moisturePct) : undefined,
    externalRef: value("externalRef").trim() || undefined, documentNumber: value("documentNumber").trim() || undefined,
    vehicleId: fields.vehicleId || undefined, lotId: fields.lotId || undefined,
    counterpartyId: fields.counterpartyId || undefined, sourcePlotId: fields.sourcePlotId || undefined,
    sourceLotId: fields.sourceLotId || undefined, targetLotId: fields.targetLotId || undefined,
  }) : "";
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void api<Preview>("/api/transactions/preview", { ...json("POST", JSON.parse(key)), signal: controller.signal }).then(
        (data) => { if (!controller.signal.aborted) setPreview({ key, data }); },
        (err: unknown) => { if (!controller.signal.aborted) setPreview({ key, error: message(err) }); },
      );
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [key]);
  const current = preview?.key === key ? preview : undefined;
  const warnings = current?.data?.warnings ?? [];
  const blocked = current?.data?.blocked || warnings.some((w) => w.code === "EXTERNAL_REF_EXISTS");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!key || !current?.data || blocked || warnings.length && !ack || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await api<{ transaction: { id: string } }>("/api/transactions",
        json("POST", { ...JSON.parse(key), acknowledgeWarnings: ack }));
      onCreated(res.transaction.id);
    } catch (err) { setError(message(err)); setAck(false); }
    finally { setBusy(false); }
  }
  const select = (label: string, key: string, choices: { value: string; label: string }[], blank?: string, required?: boolean) =>
    <SelectField label={label} name={key} choices={choices} blank={blank} required={required} value={value(key)} onChange={(v) => change(key, v)} />;
  const input = (label: string, key: string, type = "text", extra: React.InputHTMLAttributes<HTMLInputElement> = {}) =>
    <label className="ops-field">{label}<input className="field" type={type} name={key} value={value(key)} onChange={(e) => change(key, e.target.value)} {...extra} /></label>;
  return <OpsDialog open onClose={busy ? () => undefined : onClose} title="สร้างธุรกรรม" description="ระบบตรวจสิทธิ์รับซื้อ เพดานผลผลิต และเอกสารเมื่อกรอกข้อมูล">
    <form onSubmit={(e) => void submit(e)} className="ops-stack">
      <div className="ops-form-grid">
        {select("ประเภท", "type", types.map((value) => ({ value, label: txnTypes[value] })))}
        {select("ฤดูกาล", "seasonId", entries(options.seasons), "เลือกฤดูกาล", true)}
        {input("วันที่และเวลา (เวลาไทย)", "occurredAt", "datetime-local", { required: true, min: currentSeason?.startsOn + "T00:00", max: currentSeason?.endsOn + "T23:59" })}
        {select(intake ? "โรงงาน" : purchase ? "ผู้รับซื้อ" : "ผู้ส่ง", "supplierId", entries(suppliersFor(type)), "เลือกผู้ค้า", true)}
        {!purchase && select(intake ? "ผู้ส่ง" : "ผู้รับโอน", "counterpartyId",
          entries(options.suppliers.filter((r) => r.id !== fields.supplierId && (intake || r.type !== "FACTORY"))), "เลือกผู้ค้า", transfer)}
        {purchase && <div className="ops-stack">
          <label className="ops-field">ค้นหาแปลง<input className="field" value={plotSearch} onChange={(e) => setPlotSearch(e.target.value)} placeholder="Plot ID" /></label>
          {select("แปลงต้นทาง", "sourcePlotId", plots.map((p) => ({
            value: p.id, label: `${p.code} · ${statusFor("eligibility", p.eligibility)[0]} · เหลือก่อนถึงเพดาน ${quantity(p.quotas[value("seasonId")]?.cap)} kg`,
          })), "ยังไม่ระบุแปลง")}
          {selectedPlot && <div className="status-group"><StatusChip kind="model" value={selectedPlot.model} />
            <small>เหลือถึงเพดาน {quantity(selectedPlot.quotas[value("seasonId")]?.cap)} kg</small></div>}
        </div>}
        {select(transfer ? "ล็อตต้นทาง" : "ล็อตรับเข้า", "lotId", entries(ownLots), transfer ? "เลือกล็อตต้นทาง" : "สร้างล็อตใหม่", transfer)}
        {intake && select("ล็อตต้นทาง", "sourceLotId", entries(peerLots), "ยังไม่ระบุล็อต")}
        {transfer && select("ล็อตปลายทาง", "targetLotId", entries(peerLots), "สร้างล็อตใหม่")}
        {select("รถขนส่ง", "vehicleId", entries(options.vehicles.map((r) => ({ ...r, name: r.registration }))), "ยังไม่ระบุรถ")}
        {input("น้ำหนัก (kg)", "weightKg", "number", { required: true, min: 0.001, step: 0.001 })}
        {input("ความชื้น (%)", "moisturePct", "number", { min: 0, max: 100, step: 0.01 })}
        {input("Ext. Ref", "externalRef", "text", { maxLength: 150 })}
        {input("เลขที่เอกสาร", "documentNumber", "text", { maxLength: 150 })}
      </div>
      {key && !current && <p className="muted" role="status">กำลังตรวจธุรกรรม…</p>}
      {warnings.length > 0 && <Notice warning><ul>{warnings.map((w) => <li key={w.code}>{w.message}{w.kg !== undefined && ` ${quantity(w.kg)} kg`}</li>)}</ul>
        {current?.data?.blocked && <p>นโยบายระงับรายการที่เกินเพดาน</p>}
      </Notice>}
      {(error || current?.error) && <Notice warning>{error || current?.error}</Notice>}
      {!!warnings.length && !blocked && <label className="ops-check"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> รับทราบคำเตือน</label>}
      <div className="ops-footer"><Button type="button" variant="outline" onClick={onClose} disabled={busy}>ปิด</Button>
        <Button type="submit" disabled={busy || !current?.data || !!blocked || !!warnings.length && !ack}>บันทึกธุรกรรม</Button></div>
    </form>
  </OpsDialog>;
}
