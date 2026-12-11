"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api, message } from "@/components/monitoring/api";
import { BusyButton } from "@/components/monitoring/feedback";
import { landDocumentTypeLabels, landDocumentTypes } from "@/shared/land-documents";

export function UploadLandDocumentDialog({ plots, selectedId, disabled, onUploaded }: {
  plots: { id: string; code: string }[]; selectedId?: string; disabled?: boolean; onUploaded: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/land-documents", { method: "POST", body: new FormData(event.currentTarget) });
      setOpen(false);
      onUploaded();
    } catch (fault) { setError(message(fault)); }
    finally { setBusy(false); }
  }

  return <Dialog open={open} onOpenChange={(value) => { if (!busy) { setError(""); setOpen(value); } }}>
    <DialogTrigger asChild><Button type="button" variant="outline" disabled={disabled || !plots.length}>ส่งหลักฐานโฉนด</Button></DialogTrigger>
    <DialogContent>
      <DialogTitle>ส่งหลักฐานโฉนด</DialogTitle>
      <DialogDescription>ไฟล์ PDF, JPG หรือ PNG ขนาดไม่เกิน 4 MB</DialogDescription>
      <form className="work-form mt-4" onSubmit={submit}>
        <label>แปลง<select name="plotId" className="field" defaultValue={selectedId ?? ""} required>
          <option value="">เลือกแปลง</option>
          {plots.map(({ id, code }) => <option value={id} key={id}>{code}</option>)}
        </select></label>
        <label>ประเภทเอกสาร<select name="docType" className="field" required defaultValue="">
          <option value="">เลือกประเภทเอกสาร</option>
          {landDocumentTypes.map((type) => <option value={type} key={type}>{landDocumentTypeLabels[type]}</option>)}
        </select></label>
        <label>เลขที่เอกสาร<input className="field" name="docNumber" maxLength={120} required /></label>
        <label>ไฟล์หลักฐาน<input className="field" name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" required /></label>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <BusyButton type="submit" busy={busy}>ส่งหลักฐาน</BusyButton>
      </form>
    </DialogContent>
  </Dialog>;
}
