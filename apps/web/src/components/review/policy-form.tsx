"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, json, message } from "@/components/monitoring/api";
import { BusyButton, ErrorState } from "@/components/monitoring/feedback";
import { OpsDialog } from "@/components/operations/ui";
import { Button } from "@/components/ui/button";
import { dateTime, quantity } from "@/shared/monitoring";

const reasonMinLength = 3;

export function PolicyForm({ yieldCap, ndviThreshold }: { yieldCap: number; ndviThreshold: number }) {
  const router = useRouter();
  const [preview, setPreview] = useState<{ yieldCap: number; ndviThreshold: number; effectiveAt: string; reason: string }>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<number>();

  async function save() {
    setBusy(true);
    setError(undefined);
    try {
      const row = await api<{ version: number }>("/api/settings/policy", json("POST", preview));
      setSaved(row.version);
      setPreview(undefined);
      router.refresh();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  return <>
    <form className="work-form review-policy-form" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const reason = String(data.get("reason") ?? "").trim();
      if (reason.length < reasonMinLength) {
        setError(reason ? "กรอกเหตุผลอย่างน้อย 3 ตัวอักษร" : "กรอกเหตุผลก่อนส่ง");
        return;
      }
      setError(undefined);
      setPreview({
        yieldCap: Number(data.get("yieldCap")), ndviThreshold: Number(data.get("ndviThreshold")),
        effectiveAt: String(data.get("effectiveAt")) + ":00+07:00", reason,
      });
    }}>
      <div className="work-form-grid">
        <label>ผลผลิตต่อไร่ (kg)<input type="number" name="yieldCap" className="field" min="0.001" max="100000" step="any" defaultValue={yieldCap} required /></label>
        <label>เกณฑ์ NDVI ลดลง<input type="number" name="ndviThreshold" className="field" min="0.01" max="2" step="any" defaultValue={ndviThreshold} required /></label>
      </div>
      <label>เริ่มใช้ (เวลาไทย)<input type="datetime-local" name="effectiveAt" className="field" required /></label>
      <label>เหตุผล<textarea name="reason" className="field" rows={3} minLength={reasonMinLength} maxLength={1000} required /></label>
      {!preview && error && <ErrorState id="POLICY">{error}</ErrorState>}
      <div className="work-actions"><Button type="submit">ตรวจการเปลี่ยนแปลง</Button></div>
      {saved !== undefined && <p role="status">บันทึกนโยบายรุ่น {saved} แล้ว</p>}
    </form>
    <OpsDialog open={!!preview} onClose={() => {
      if (busy) return;
      setPreview(undefined);
      setError(undefined);
    }} title="ยืนยันนโยบายรุ่นใหม่">
      {preview && <div className="work-form">
        <p>ผลผลิตต่อไร่ (kg) จาก <strong>{quantity(yieldCap, 3)}</strong> เป็น <strong>{quantity(preview.yieldCap, 3)}</strong></p>
        <p>เกณฑ์ NDVI จาก <strong>{quantity(ndviThreshold, 4)}</strong> เป็น <strong>{quantity(preview.ndviThreshold, 4)}</strong></p>
        <p>เริ่มใช้ <time className="mono">{dateTime(preview.effectiveAt)}</time></p>
        <p className="review-notes">{preview.reason}</p>
        {error && <ErrorState id="POLICY">{error}</ErrorState>}
        <BusyButton type="button" busy={busy} onClick={save}>บันทึกรุ่นใหม่</BusyButton>
      </div>}
    </OpsDialog>
  </>;
}
