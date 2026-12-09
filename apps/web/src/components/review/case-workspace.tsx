"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { BusyButton, ErrorState } from "@/components/monitoring/feedback";
import { api, json, message, UiError } from "@/components/monitoring/api";
import { SectionHeader } from "@/components/monitoring/ui";
import { SentinelComparison } from "@/components/monitoring/sentinel-comparison";
import { OpsDialog, SelectField } from "@/components/operations/ui";
import { Button } from "@/components/ui/button";
import { sendBackCase } from "@/server/review/actions";
import { day } from "@/shared/monitoring";
import { optionsOf, uploadLimit } from "@/shared/operations";
import { needsReviewConfirmation, outcomeLabels, type VisitOutcome } from "@/shared/review";

type Pair = { beforeId: string; afterId: string };
type Controls = {
  id: string; officers: { id: string; name: string }[]; assigneeId: string | null; canClaim: boolean;
  canWrite: boolean; canConfirm: boolean; canSendBack: boolean; awaiting: boolean; closed: boolean; lastVisit?: VisitOutcome;
  eligibility?: string | null; redModel?: boolean; existingPair?: Pair; legacyPending: boolean;
};

export function CaseWorkspace({ controls, plotId, seasonId, initial, evidence, history }: {
  controls: Controls; plotId?: string; seasonId?: string; initial?: { before: string; after: string };
  evidence: ReactNode; history: ReactNode;
}) {
  const [tab, setTab] = useState<"evidence" | "review">("evidence");
  const [imageryOpen, setImageryOpen] = useState(false);
  const [pair, setPair] = useState<Pair>();
  return <>
    <nav className="review-tabs review-mobile-tabs" aria-label="ส่วนของเคส">
      <button type="button" aria-pressed={tab === "evidence"} onClick={() => setTab("evidence")}>หลักฐาน</button>
      <button type="button" aria-pressed={tab === "review"} onClick={() => setTab("review")}>การตรวจสอบ</button>
    </nav>
    <div className="review-workspace" data-mobile-tab={tab}>
      <div className="detail-column review-evidence">{evidence}
        {plotId && <details className="work-panel detail-block review-imagery" onToggle={(event) => {
          if (event.currentTarget.open) setImageryOpen(true);
        }}>
          <summary>ภาพก่อนและหลัง Sentinel-2</summary>
          {imageryOpen && <SentinelComparison id={plotId} seasonId={seasonId} canRefresh={controls.canWrite} allowRequest={false}
            initial={initial} onPair={setPair} />}
        </details>}
      </div>
      <div className="detail-column review-actions">
        <CaseControls key={controls.id + ":" + controls.awaiting + ":" + controls.legacyPending + ":" + controls.closed}
          {...controls} imagery={pair ?? controls.existingPair} />
        {history}
      </div>
    </div>
  </>;
}

function CaseControls(props: Controls & { imagery?: Pair }) {
  const router = useRouter();
  const { id, officers, assigneeId, canClaim, canWrite, canConfirm, canSendBack, awaiting, closed, lastVisit, eligibility, redModel, imagery, legacyPending } = props;
  const [dialog, setDialog] = useState<"visit" | "close" | "confirm" | "send_back" | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [outcome, setOutcome] = useState<VisitOutcome>(lastVisit ?? "INSUFFICIENT");
  const endpoint = "/api/review/" + id;
  const choices = optionsOf(outcomeLabels);

  async function submit(run: () => Promise<unknown>) {
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      await run();
      setDialog(null);
      router.refresh();
    } catch (error) { setError(message(error)); }
    finally { setPending(false); }
  }
  const send = (request: RequestInit, path = endpoint) => submit(() => api(path, request));
  function open(next: typeof dialog) {
    setError(undefined);
    if (next === "close") setOutcome(lastVisit ?? "INSUFFICIENT");
    setDialog(next);
  }
  function visit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const notes = String(data.get("notes") ?? "").trim();
    if (!notes) {
      setError("กรอกบันทึกก่อนส่ง");
      return;
    }
    data.set("notes", notes);
    const file = data.get("photo");
    if (file instanceof File && file.size > uploadLimit) {
      setError("รูปต้องมีขนาดไม่เกิน 4 MB");
      return;
    }
    void send({ method: "POST", body: data }, endpoint + "/visits");
  }
  const needsSecond = needsReviewConfirmation(outcome, eligibility, redModel);
  const requiresReason = !lastVisit || lastVisit !== outcome;

  if (!canWrite || closed) return null;

  return <section className="work-panel detail-block">
    <SectionHeader title="จัดการเคส" />
    {legacyPending || awaiting ? <div className="work-actions">
        {legacyPending ? <p className="muted">ผลตัดสินนี้รอยืนยันในศูนย์ Anomaly</p>
          : canConfirm ? <Button type="button" onClick={() => open("confirm")}>ยืนยันผลและปิดเคส</Button>
            : <p className="muted">รอเจ้าหน้าที่อีกคนยืนยันผล</p>}
        {canSendBack && <Button type="button" variant="outline" onClick={() => open("send_back")}>ส่งกลับให้ตรวจเพิ่ม</Button>}
      </div> : <div className="work-form">
        <form className="review-assign" onSubmit={(event) => {
          event.preventDefault();
          void send(json("PATCH", { action: "assign", assigneeId: new FormData(event.currentTarget).get("assigneeId") }));
        }}>
          <SelectField key={assigneeId ?? "unassigned"} name="assigneeId" label="ผู้รับผิดชอบ"
            blank="เลือกเจ้าหน้าที่" choices={officers.map(({ id, name }) => ({ value: id, label: name }))}
            defaultValue={assigneeId ?? ""} required />
          <BusyButton variant="outline" type="submit" busy={pending}>มอบหมาย</BusyButton>
        </form>
        <div className="work-actions">
          {canClaim && !assigneeId && <BusyButton type="button" variant="outline" busy={pending}
            onClick={() => send(json("PATCH", { action: "claim" }))}>รับเคส</BusyButton>}
          <Button type="button" variant="outline" disabled={pending} onClick={() => open("visit")}>บันทึกลงพื้นที่</Button>
          <Button type="button" disabled={pending} onClick={() => open("close")}>สรุปและปิดเคส</Button>
        </div>
      </div>}
    {!dialog && error && <ErrorState id="REVIEW">{error}</ErrorState>}
    <OpsDialog open={dialog === "visit"} onClose={() => { if (!pending) open(null); }} title="บันทึกลงพื้นที่">
      <form className="work-form" onSubmit={visit}>
        <label>วันที่ลงพื้นที่<input className="field" type="date" name="visitedOn" defaultValue={day(new Date())} max={day(new Date())} required /></label>
        <SelectField label="ผลลงพื้นที่" name="outcome" choices={choices} blank="เลือกผลลงพื้นที่" required />
        <label>บันทึก<textarea className="field" rows={4} name="notes" maxLength={2000} required /></label>
        <label>รูปลงพื้นที่ (JPG / PNG ไม่เกิน 4 MB)<input className="field" type="file" name="photo" accept="image/jpeg,image/png" /></label>
        {error && <ErrorState id="VISIT">{error}</ErrorState>}
        <BusyButton type="submit" busy={pending}>บันทึกการลงพื้นที่</BusyButton>
      </form>
    </OpsDialog>
    <OpsDialog open={dialog === "close"} onClose={() => { if (!pending) open(null); }} title="สรุปและปิดเคส">
      <form className="work-form" onSubmit={(event) => {
        event.preventDefault();
        const enteredReason = String(new FormData(event.currentTarget).get("reason") ?? "");
        const reason = enteredReason.trim();
        if (!reason && (requiresReason || enteredReason)) {
          setError("กรอกเหตุผลก่อนส่ง");
          return;
        }
        void send(json("POST", { action: "close", outcome, reason, imagery }));
      }}>
        <SelectField label="ผลตัดสิน" choices={choices} value={outcome} onChange={(value) => setOutcome(value as VisitOutcome)} />
        <label>{requiresReason ? "เหตุผล" : "เหตุผลเพิ่มเติม"}<textarea className="field" name="reason" rows={4}
          required={requiresReason} maxLength={2000} /></label>
        {eligibility && <p>{outcome === "INSUFFICIENT" ? "ใช้สิทธิ์รับซื้อเดิม" :
          outcome === "ENCROACHMENT" ? "ผลตัดสินให้แปลงไม่มีสิทธิ์รับซื้อ" : "ผลตัดสินให้แปลงรับซื้อได้"}</p>}
        {needsSecond && <p>เจ้าหน้าที่อีกคนต้องยืนยันก่อนปิดเคส</p>}
        {error && <ErrorState id="DECISION">{error}</ErrorState>}
        <BusyButton type="submit" busy={pending}>{needsSecond ? "ส่งให้เจ้าหน้าที่อีกคนยืนยัน" : "ยืนยันปิดเคส"}</BusyButton>
      </form>
    </OpsDialog>
    <OpsDialog open={dialog === "confirm"} onClose={() => { if (!pending) open(null); }} title="ยืนยันผลและปิดเคส"
      description={eligibility ? "ระบบจะบันทึกชื่อผู้ยืนยันและใช้ผลตัดสินกับสิทธิ์รับซื้อของแปลง" : "ระบบจะบันทึกชื่อผู้ยืนยันและปิดเคส"}>
      {error && <ErrorState id="CONFIRM">{error}</ErrorState>}
      <BusyButton type="button" busy={pending} onClick={() => send(json("POST", { action: "confirm" }))}>ยืนยันและปิดเคส</BusyButton>
    </OpsDialog>
    <OpsDialog open={dialog === "send_back"} onClose={() => { if (!pending) open(null); }} title="ส่งกลับให้ตรวจเพิ่ม">
      <form className="work-form" onSubmit={(event) => {
        event.preventDefault();
        const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
        if (!reason) {
          setError("กรอกเหตุผลก่อนส่ง");
          return;
        }
        void submit(async () => {
          const error = await sendBackCase(id, reason);
          if (error) throw new UiError(error);
        });
      }}>
        <label>เหตุผล<textarea className="field" name="reason" rows={4} maxLength={2000} required /></label>
        {error && <ErrorState id="SEND-BACK">{error}</ErrorState>}
        <BusyButton type="submit" busy={pending}>ส่งกลับ</BusyButton>
      </form>
    </OpsDialog>
  </section>;
}
