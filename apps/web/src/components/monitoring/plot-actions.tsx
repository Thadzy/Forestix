"use client";

import { ClipboardCheck, ScanLine } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { analysisMaxAttempts, type JobState } from "@/shared/domain";
import { quantity } from "@/shared/monitoring";
import { api, json, message } from "./api";
import { BusyButton, Toast, type Notice } from "./feedback";
import { StatusChip } from "./ui";

export type Job = { id: string; state: JobState; attempt: number; createdAt: Date | string; completedAt: Date | string | null; outcome: string | null };
const running = (job?: Job) => job?.state === "QUEUED" || job?.state === "PROCESSING";

export function AnalysisAction({ id, enabled, initialJob, cutoffDate, onComplete, short }: {
  id: string; enabled: boolean; initialJob?: Job; cutoffDate?: string; onComplete: () => void; short?: boolean;
}) {
  const [localJob, setJob] = useState<Job>();
  const job = localJob ?? initialJob;
  const [busy, setBusy] = useState(false);
  const [clock, setClock] = useState(() => initialJob ? +new Date(initialJob.createdAt) : 0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [cancel, setCancel] = useState(false);
  const [retryAt, setRetryAt] = useState(0);
  const [pollFailed, setPollFailed] = useState(false);
  const jobId = job?.id;
  const active = running(job);
  useEffect(() => {
    if (!jobId || !active || pollFailed) return;
    const stop = new AbortController();
    const timer = window.setInterval(async () => {
      setClock(Date.now());
      try {
        const { job: update } = await api<{ job: Job }>("/api/jobs/" + jobId, { signal: stop.signal });
        if (stop.signal.aborted) return;
        setJob(update);
        if (!running(update)) {
          window.clearInterval(timer);
          onComplete();
        }
      } catch {
        if (!stop.signal.aborted) setPollFailed(true);
      }
    }, 1500);
    return () => { window.clearInterval(timer); stop.abort(); };
  }, [jobId, active, onComplete, retryAt, pollFailed]);

  async function change(method: "POST" | "DELETE") {
    setBusy(true);
    try {
      const response = await api<{ job: Job }>(method === "POST" ? "/api/jobs" : "/api/jobs/" + jobId,
        method === "POST" ? json("POST", { plotId: id, cutoffDate }) : { method });
      setJob(response.job);
      setPollFailed(false);
      setClock(Date.now());
      if (method === "DELETE") { setCancel(false); onComplete(); }
    } catch (error) {
      setNotice({ text: message(error), error: true });
      if (method === "POST") onComplete();
    } finally { setBusy(false); }
  }
  const elapsed = job ? Math.max(0, Math.floor(((job.completedAt ? +new Date(job.completedAt) : clock) - +new Date(job.createdAt)) / 1000)) : 0;
  return <div className="analysis-action" id={"analysis-" + id}>
    {enabled && !active && <BusyButton busy={busy} variant="default" onClick={() => void change("POST")}><ScanLine />{short ? "วิเคราะห์" : "วิเคราะห์ใหม่"}</BusyButton>}
    {job && <div className="job-status">
      <StatusChip kind="job" value={job.state} /><span className="mono">{quantity(elapsed, 0)} วิ. · ครั้งที่ {job.attempt}/{analysisMaxAttempts}</span>
      {job.outcome === "NO_RESULT" && <span className="muted">ไม่มีผลวิเคราะห์สำหรับขอบแปลงนี้</span>}
      {enabled && active && <Button variant="outline" size="sm" onClick={() => setCancel(true)}>ยกเลิกงาน</Button>}
      {pollFailed && <Button variant="outline" size="sm" onClick={() => { setPollFailed(false); setRetryAt((count) => count + 1); }}>โหลดสถานะอีกครั้ง</Button>}
    </div>}
    <Dialog open={cancel} onOpenChange={setCancel}><DialogContent>
      <DialogTitle>ยกเลิกงานวิเคราะห์</DialogTitle>
      <DialogDescription>งานนี้จะหยุด ผลวิเคราะห์เดิมของแปลงจะยังอยู่ในประวัติ</DialogDescription>
      <BusyButton busy={busy} variant="destructive" onClick={() => void change("DELETE")}>ยกเลิกงานวิเคราะห์</BusyButton>
    </DialogContent></Dialog>
    <Toast notice={notice} close={() => setNotice(null)} />
  </div>;
}

export function ReviewAction({ ids, seasonId, onComplete, label = "ส่งตรวจ", initialReason, link, imagery }: {
  ids: string[]; seasonId?: string; onComplete?: () => void; label?: string; initialReason?: string; link?: boolean;
  imagery?: { beforeId: string; afterId: string };
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  return <>
    {link ? <button type="button" className="work-link sentinel-review" onClick={() => setOpen(true)} disabled={!ids.length}>{label}</button>
      : <Button variant="outline" onClick={() => setOpen(true)} disabled={!ids.length}><ClipboardCheck />{label}</Button>}
    <Dialog open={open} onOpenChange={(next) => { if (!busy) setOpen(next); }}><DialogContent>
      <DialogTitle>ส่งเข้าคิวตรวจ</DialogTitle>
      <DialogDescription>เพิ่มคำขอตรวจสำหรับ {quantity(ids.length, 0)} แปลง แปลงที่อยู่ในคิวแล้วจะใช้รายการเดิม</DialogDescription>
      <form className="work-form" onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        const reason = new FormData(event.currentTarget).get("reason");
        try {
          const result = await api<{ created: number; existing: number }>("/api/plots/review", json("POST", { plotIds: ids, seasonId, reason, imagery }));
          setNotice({ text: `ส่งตรวจ ${result.created} แปลง · อยู่ในคิวแล้ว ${result.existing} แปลง` });
          setOpen(false);
          onComplete?.();
        } catch (error) { setNotice({ text: message(error), error: true }); }
        finally { setBusy(false); }
      }}>
        <label>เหตุผล<textarea className="field" name="reason" defaultValue={initialReason} required minLength={3} maxLength={1000} rows={3} /></label>
        <BusyButton busy={busy} type="submit">ส่งเข้าคิวตรวจ</BusyButton>
      </form>
    </DialogContent></Dialog>
    <Toast notice={notice} close={() => setNotice(null)} />
  </>;
}
