"use client";

import { Download, RotateCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { quantity, url } from "@/shared/monitoring";
import { api, json, message } from "./api";
import { BusyButton, Toast, type Notice } from "./feedback";

export function OverviewActions({ canRun, seasonId, season, canExport = true }: {
  canRun: boolean; seasonId?: string; season?: string; canExport?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  return <>
    {canRun && <BusyButton busy={busy} onClick={async () => {
      setBusy(true);
      try {
        const result = await api<{ detected: number; created: number }>("/api/anomalies/run", json("POST", { seasonId }));
        setNotice({ text: `ตรวจพบ ${quantity(result.detected, 0)} รายการ · เปิดใหม่ ${quantity(result.created, 0)} รายการ` });
        router.refresh();
      } catch (error) { setNotice({ text: message(error), error: true }); }
      finally { setBusy(false); }
    }}><RotateCw />ตรวจหาความผิดปกติ</BusyButton>}
    {canExport && <Button asChild variant="outline"><a href={url("/api/monitoring/export", { season })} download><Download />ส่งออก CSV</a></Button>}
    <Toast notice={notice} close={() => setNotice(null)} />
  </>;
}
