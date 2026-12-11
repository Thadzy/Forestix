"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, json, message } from "@/components/monitoring/api";
import { BusyButton } from "@/components/monitoring/feedback";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function ReviewLandDocument({ id, number }: { id: string; number: string }) {
  const router = useRouter();
  const [reject, setReject] = useState(false);
  const [busy, setBusy] = useState<"VERIFIED" | "REJECTED">();
  const [error, setError] = useState("");

  async function decide(status: "VERIFIED" | "REJECTED", reviewNote?: string) {
    setBusy(status);
    setError("");
    try {
      await api(`/api/land-documents/${id}`, json("PATCH", { status, reviewNote }));
      setReject(false);
      router.refresh();
    } catch (fault) { setError(message(fault)); }
    finally { setBusy(undefined); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void decide("REJECTED", String(new FormData(event.currentTarget).get("reviewNote") ?? ""));
  }

  return <div className="flex flex-wrap items-center gap-2">
    <BusyButton type="button" size="sm" variant="outline" busy={busy === "VERIFIED"} disabled={!!busy}
      onClick={() => void decide("VERIFIED")}>ยืนยัน</BusyButton>
    <Dialog open={reject} onOpenChange={(value) => { if (!busy) { setError(""); setReject(value); } }}>
      <DialogTrigger asChild><Button type="button" size="sm" variant="outline" disabled={!!busy}>ไม่ผ่าน</Button></DialogTrigger>
      <DialogContent>
        <DialogTitle>เอกสารไม่ผ่าน</DialogTitle>
        <DialogDescription>เลขที่ {number}</DialogDescription>
        <form className="work-form mt-4" onSubmit={submit}>
          <label>เหตุผล<textarea className="field" name="reviewNote" rows={3} maxLength={2_000} required /></label>
          {error && <p className="text-red-700" role="alert">{error}</p>}
          <BusyButton type="submit" variant="destructive" busy={busy === "REJECTED"}>บันทึกผลตรวจ</BusyButton>
        </form>
      </DialogContent>
    </Dialog>
    {!reject && error && <p className="text-red-700" role="alert">{error}</p>}
  </div>;
}
