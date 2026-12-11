"use client";

import { useState } from "react";
import Papa from "papaparse";
import { FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, json, message, UiError } from "@/components/monitoring/api";
import { csvColumns, forestixColumns, uploadLimit, type ImportSummary } from "@/shared/operations";
import { districtLabel, outsideNanWarning, quantity } from "@/shared/monitoring";
import { DownloadText, Notice, OpsDialog, OpsTable } from "./ui";

type Kind = keyof typeof csvColumns | "plots" | "intakes" | "forestix";
export function ImportTemplate({ kind }: { kind: Kind }) {
  if (kind === "plots") return <Button variant="outline" asChild><a href="/plots-template.geojson" download>ดาวน์โหลดเทมเพลต</a></Button>;
  const config = csvColumns[kind === "intakes" ? "transactions" : kind === "forestix" ? "transactions" : kind];
  const header = kind === "forestix" ? forestixColumns : [...config.required, ...config.optional];
  const example = kind === "intakes" ? "\r\nINTAKE," + ",".repeat(header.length - 2) : "";
  return <DownloadText name={kind === "forestix" ? "predictions-template.csv" : kind + "-template.csv"} content={header.join(",") + example + "\r\n"} label="ดาวน์โหลดเทมเพลต" />;
}

const stepNames = ["เลือกไฟล์", "ตรวจ schema", "ดูตัวอย่าง", "ยืนยันนำเข้า"];
export function ImportWizard({ kind, onClose, onCommit }: { kind: Kind; onClose: () => void; onCommit: () => void }) {
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File>();
  const [evidence, setEvidence] = useState<File>();
  const [preview, setPreview] = useState<ImportSummary>();
  const [result, setResult] = useState<ImportSummary>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [ack, setAck] = useState(false);
  const forestix = kind === "forestix";
  const geo = kind === "plots";
  const endpoint = geo ? "/api/plots/import" : kind === "transactions" ? "/api/transactions/import"
    : forestix ? "/api/data/forestix" : "/api/data/" + kind + "/import";

  async function submit(mode: "preview" | "commit") {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      if (file.size + (evidence?.size ?? 0) > uploadLimit) throw new UiError("ไฟล์รวมต้องไม่เกิน 4 MB");
      let request: RequestInit;
      if (forestix) {
        const body = new FormData();
        body.set("mode", mode);
        body.set("predictions", file);
        if (evidence) body.set("evidence", evidence);
        request = { method: "POST", body };
      } else {
        const contents = await file.text();
        let data;
        try { data = geo ? { collection: JSON.parse(contents) } : { csv: contents, acknowledgeWarnings: ack }; }
        catch { throw new UiError("อ่านไฟล์ GeoJSON ไม่ได้"); }
        request = json("POST", { filename: file.name, mode, ...data });
        if (new Blob([String(request.body)]).size > uploadLimit) throw new UiError("ข้อมูลที่ส่งต้องไม่เกิน 4 MB");
      }
      const response = await api<ImportSummary>(endpoint, request);
      if (mode === "preview") {
        setPreview(response);
        setStep(1);
      } else {
        setResult(response);
      }
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }

  const summary = result ?? preview;
  const partial = !!(result?.chunkFailures?.length || result?.finalizationFailed);
  const close = result ? onCommit : onClose;
  const heading = forestix ? "นำเข้าผล Forestix" : geo ? "นำเข้า GeoJSON" : "นำเข้า CSV";
  return <OpsDialog open onClose={busy ? () => undefined : close} title={heading}>
    <ol className="ops-steps">{stepNames.map((title, index) => <li key={title} aria-current={step === index ? "step" : undefined}>
      <span>{index + 1}</span>{title}
    </li>)}</ol>
    {error && <Notice warning>{error}</Notice>}
    {step === 0 && <div className="ops-stack">
      <label className="ops-dropzone"><FileUp size={22} aria-hidden="true" /> {geo ? "ไฟล์ GeoJSON" : forestix ? "ไฟล์ predictions.json / CSV" : "ไฟล์ CSV"}
        <input type="file" accept={geo ? ".geojson,.json" : forestix ? ".json,.csv" : ".csv"}
          onChange={(e) => { setFile(e.target.files?.[0]); setPreview(undefined); setAck(false); setError(""); }} />
        <small>ขนาดอัปโหลดรวมไม่เกิน 4 MB</small>
      </label>
      {forestix && <label className="ops-field">หลักฐาน SVG หรือ ZIP (ถ้ามี)
        <input type="file" accept=".svg,.zip" onChange={(e) => { setEvidence(e.target.files?.[0]); setPreview(undefined); }} />
      </label>}
      <div><ImportTemplate kind={kind} /></div>
      {kind !== "forestix" && kind !== "plots" && <p className="muted">คอลัมน์ที่ลงท้ายด้วย Id ใช้ ID จากตารางจัดการข้อมูล วันที่ธุรกรรมใช้ ISO 8601 พร้อมเขตเวลา</p>}
    </div>}
    {step === 1 && preview && <div className="ops-stack">
      <Notice>อ่าน {file?.name} ได้แล้ว ตรวจ {quantity(preview.total, 0)} รายการ</Notice>
      {!!preview.outsideNan && <Notice warning>{outsideNanWarning} · {quantity(preview.outsideNan, 0)} แปลง</Notice>}
      <p>ระบบจับคู่{geo ? "ข้อมูล FeatureCollection และ properties" : "คอลัมน์ตามชื่อในเทมเพลต"} พบข้อผิดพลาด {quantity(preview.invalid, 0)} รายการ</p>
      {preview.errors.length > 0 && <p className="muted">แถว {preview.errors.slice(0, 3).map((row) => row.row + " · " + row.error).join(" / ")}</p>}
    </div>}
    {step >= 2 && summary && <div className="ops-stack">
      <Notice>{result ? `นำเข้าแล้ว ${quantity(result.inserted, 0)} รายการ` : `ใช้ได้ ${quantity(summary.valid, 0)} จาก ${quantity(summary.total, 0)} รายการ`}
        {summary.invalid > 0 && ` · ผิดพลาด ${summary.invalid}`}{!!summary.skipped && ` · ข้าม ${summary.skipped}`}
        {!!summary.warned && ` · มีคำเตือน ${summary.warned}`}</Notice>
      {result?.rowsDone !== undefined && <p>ประมวลผลแล้ว {quantity(result.rowsDone, 0)} จาก {quantity(result.total, 0)} แถว</p>}
      {partial && <Notice warning>
        {result?.chunkFailures?.map(({ firstRow, lastRow }) => `บันทึกชุดแถว ${firstRow}–${lastRow} ไม่สำเร็จ `)}
        {result?.finalizationFailed && "สรุปผลการนำเข้าไม่สำเร็จ "}
        ลองนำเข้าไฟล์เดิมอีกครั้ง ระบบจะข้ามรายการที่บันทึกแล้ว
      </Notice>}
      {step === 2 && <OpsTable label="ตัวอย่าง 50 รายการแรก" rows={preview?.preview ?? []} columns={[
        { key: "row", label: "แถว", cell: (r) => r.row },
        { key: "label", label: "ข้อมูล", priority: true, cell: (r) => [r.code, r.label ?? (r.district && districtLabel(r.district, r.warning === outsideNanWarning))].filter(Boolean).join(" · ") || "—" },
        { key: "status", label: "ผลตรวจ", priority: true, cell: (r) => r.error ?? r.warning ?? (r.warnings?.length
          ? r.warnings.map((w) => w.message + (w.kg ? ` ${quantity(w.kg)} kg` : "")).join(" · ") : r.status === "SKIPPED" ? "มีรายการแล้ว" : "ใช้ได้") },
      ]} />}
      {step === 3 && !result && <p>ระบบจะตรวจข้อมูลอีกครั้งและบันทึกแถวที่ใช้ได้ พร้อมประวัติการนำเข้า</p>}
      {result?.jobId && <p className="mono break-all">Import ID {result.jobId}</p>}
    </div>}
    {step >= 1 && !!summary?.errors.length && <div className="mt-3"><DownloadText name="row-errors.csv" label="ดาวน์โหลดข้อผิดพลาดรายแถว"
      content={Papa.unparse(summary.errors.map(({ row, error }) => ({ row, error })), { escapeFormulae: true })} /></div>}
    {step === 3 && !result && !!preview?.warned && <label className="ops-check">
      <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> รับทราบคำเตือน
    </label>}
    <div className="ops-footer">
      {step > 0 && !result && <Button variant="outline" disabled={busy} onClick={() => { setStep(step - 1); setError(""); }}>ย้อนกลับ</Button>}
      {step === 0 && <Button disabled={!file || busy} onClick={() => void submit("preview")}>{busy ? "กำลังตรวจไฟล์…" : "ตรวจ schema"}</Button>}
      {step === 1 && <Button onClick={() => setStep(2)}>ดูตัวอย่าง</Button>}
      {step === 2 && <Button disabled={!preview?.valid} onClick={() => setStep(3)}>ตรวจรายการก่อนนำเข้า</Button>}
      {step === 3 && !result && <Button disabled={busy || !!preview?.warned && !ack} onClick={() => void submit("commit")}>{busy ? "กำลังนำเข้า…" : "ยืนยันนำเข้า"}</Button>}
      {partial && <Button disabled={busy} onClick={() => void submit("commit")}>{busy ? "กำลังนำเข้า…" : "ลองไฟล์เดิมอีกครั้ง"}</Button>}
      {result && <Button onClick={close}>เสร็จสิ้น</Button>}
    </div>
  </OpsDialog>;
}
