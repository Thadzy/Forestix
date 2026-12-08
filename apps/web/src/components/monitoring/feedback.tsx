"use client";

import { LoaderCircle, OctagonAlert, X } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import type { ComponentProps } from "react";

export function BusyButton({ busy, children, disabled, ...props }: ComponentProps<typeof Button> & { busy?: boolean }) {
  return <Button {...props} disabled={busy || disabled} aria-busy={busy || undefined}>{busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}{children}</Button>;
}

export function ErrorState({ retry, id, children }: { retry?: () => void; id?: string; children: React.ReactNode }) {
  return <div className="empty-state work-error" role="alert"><OctagonAlert aria-hidden="true" /><h2>{children}</h2>
    {id && <code>{id}</code>}{retry && <Button type="button" variant="outline" onClick={retry}>ลองใหม่</Button>}</div>;
}

export type Notice = { text: string; error?: boolean };
export function Toast({ notice, close }: { notice: Notice | null; close: () => void }) {
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(close, 4000);
    return () => window.clearTimeout(timer);
  }, [notice, close]);
  return notice && <div className="work-toast" role={notice.error ? "alert" : "status"} data-error={notice.error || undefined}>
    {notice.text}<button className="icon-button" aria-label="ปิดการแจ้งเตือน" title="ปิดการแจ้งเตือน" onClick={close}><X /></button></div>;
}
