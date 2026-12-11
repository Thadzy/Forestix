"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { api, json, message } from "@/components/monitoring/api";
import { SectionHeader } from "@/components/monitoring/ui";
import { Notice, OpsDialog, useActionReady } from "@/components/operations/ui";
import { Button } from "@/components/ui/button";

export function CaseDetection({ seasonId }: { seasonId?: string }) {
  const router = useRouter();
  const ready = useActionReady();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; error?: boolean }>();
  return <div className="case-detection">
    <Button variant="outline" disabled={!ready || busy} onClick={async () => {
      setBusy(true);
      setResult(undefined);
      try {
        const result = await api<{ detected: number; created: number }>("/api/anomalies/run", json("POST", { seasonId }));
        setResult({ text: "เพิ่ม " + result.created + " เคส จาก " + result.detected + " สัญญาณ" });
        router.refresh();
      } catch (error) { setResult({ text: message(error), error: true }); }
      finally { setBusy(false); }
    }}>{busy ? "กำลังตรวจ…" : "ตรวจหาความผิดปกติ"}</Button>
    {result && <p role={result.error ? "alert" : "status"}>{result.text}</p>}
  </div>;
}

type Action = { status: string; label: string; confirm?: boolean };

export function AnomalyActions({ id, actions, proposal }: { id: string; actions: Action[]; proposal?: string | null }) {
  const router = useRouter();
  const [action, setAction] = useState<Action>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!actions.length && !proposal) return null;

  async function submit(event: FormEvent<HTMLFormElement>, selected: Action) {
    event.preventDefault();
    if (busy) return;
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (reason.length < 3) {
      setError("กรอกเหตุผลอย่างน้อย 3 ตัวอักษร");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("/api/anomalies/" + id, json("PATCH", { status: selected.status, reason, confirm: selected.confirm }));
      setAction(undefined);
      router.refresh();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  return <section className="work-panel detail-block">
    <SectionHeader title={proposal ? "เหตุผลที่เสนอให้ยืนยัน" : "จัดการความผิดปกติ"} />
    {proposal && <p>{proposal}</p>}
    {actions.length > 0 && <div className="work-actions">{actions.map((item) =>
      <Button key={item.status} variant="outline" onClick={() => { setError(""); setAction(item); }}>{item.label}</Button>)}</div>}
    {action && <OpsDialog open title={action.label} onClose={() => { if (!busy) setAction(undefined); }}>
      <form className="work-form" onSubmit={(event) => void submit(event, action)}>
        <label>เหตุผล<textarea className="field" name="reason" minLength={3} maxLength={2000} rows={4} required /></label>
        {error && <Notice warning>{error}</Notice>}
        <Button type="submit" disabled={busy}>{busy ? "กำลังบันทึก…" : "ยืนยัน"}</Button>
      </form>
    </OpsDialog>}
  </section>;
}
