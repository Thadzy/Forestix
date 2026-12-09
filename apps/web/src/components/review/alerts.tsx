"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api, message } from "@/components/monitoring/api";
import { OpsDialog } from "@/components/operations/ui";
import { Button } from "@/components/ui/button";
import { dateTime, url } from "@/shared/monitoring";

type AlertFeed = { items: { id: string; code: string; kind: "RED" | "SENTINEL"; plotCode: string | null; at: string }[]; count: number; asOf: string };

export function ReviewAlerts({ userId, season }: { userId: string; season: string }) {
  const key = "woodsense.alerts.v1:" + userId;
  const pathname = usePathname();
  const [data, setData] = useState<AlertFeed>();
  const [error, setError] = useState<string>();
  const [open, setOpen] = useState(false);
  const count = data?.count ?? 0;

  useEffect(() => {
    let current = true;
    const refresh = () => {
      const since = window.localStorage.getItem(key);
      api<AlertFeed>(url("/api/review/alerts", { since })).then((result) => {
        if (!current || window.localStorage.getItem(key) !== since) return;
        setData(result);
        setError(undefined);
      }).catch((error: unknown) => { if (current) setError(message(error)); });
    };
    refresh();
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      current = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [key, pathname]);

  function close() {
    if (data) {
      window.localStorage.setItem(key, data.asOf);
      setData({ ...data, count: 0, items: [] });
    }
    setOpen(false);
  }

  return <>
    <Button className="review-bell" type="button" variant="ghost" size="icon" aria-label={count ? "แจ้งเตือน " + count + " รายการใหม่" : "แจ้งเตือน"}
      title="แจ้งเตือน" onClick={() => setOpen(true)}>
      <Bell aria-hidden="true" />{count > 0 && <span className="review-count">{count > 99 ? "99+" : count}</span>}
    </Button>
    <OpsDialog open={open} onClose={close} title="แจ้งเตือน">
      {error ? <p role="alert">{error}</p> : !data ? <p role="status">กำลังโหลดแจ้งเตือน</p> : data.items.length ?
        <ul className="linked-cases review-alerts">
          {data.items.map((item) => <li key={item.id}>
            <Link className="work-link" href={url("/review/" + item.id, { season })} onClick={close}>
              {item.kind === "SENTINEL" ? "Sentinel-2 พบการเปลี่ยนแปลง" : "ความเสี่ยงแดง"} · {item.plotCode ?? item.code.slice(0, 13)}
            </Link>
            <time className="muted mono">{dateTime(item.at)}</time>
          </li>)}
          {data.count > data.items.length && <li><Link className="work-link" href={url("/review", { season })} onClick={close}>ดูคิวตรวจสอบ</Link></li>}
        </ul> : <p className="muted">ยังไม่มีแจ้งเตือนใหม่</p>}
    </OpsDialog>
  </>;
}
