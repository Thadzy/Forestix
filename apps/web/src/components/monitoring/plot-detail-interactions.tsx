"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Download, Ellipsis, Expand, Images, MapPin } from "lucide-react";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { MapPlot, MapOverlap } from "@/shared/monitoring";
import type { PlotGeometry } from "@/shared/domain";
import { AnalysisAction, ReviewAction, type Job } from "./plot-actions";
import { MapCanvas } from "./map-shared";
import { SentinelComparison } from "./sentinel-comparison";

const ContextImagery = dynamic(() => import("./context-imagery"), { ssr: false, loading: () =>
  <div className="work-skeleton" aria-label="กำลังโหลดภาพดาวเทียม" style={{ height: 320 }} /> });

export function DetailActions({ id, seasonId, initialJob, cutoffDate, enabled, short }: {
  id: string; seasonId?: string; initialJob?: Job; cutoffDate: string; enabled: boolean; short?: boolean;
}) {
  const router = useRouter();
  const refresh = useCallback(() => router.refresh(), [router]);
  return <>
    <AnalysisAction id={id} enabled={enabled} initialJob={initialJob} cutoffDate={cutoffDate} onComplete={refresh} short={short} />
    {enabled && <ReviewAction ids={[id]} seasonId={seasonId} />}
  </>;
}

export function PlotOverviewMap({ id, plots, focus, overlaps, href }: { id: string; plots: MapPlot[]; focus: PlotGeometry; overlaps: MapOverlap[]; href: string }) {
  return <div className="detail-map-frame">
    <MapCanvas plots={plots} focus={focus} navigation overlaps={overlaps} selected={id} />
    <Button asChild variant="outline" className="detail-map-link"><Link href={href}><MapPin />เปิดในแผนที่</Link></Button>
  </div>;
}

export function PlotMore({ href, code, geometry }: { href: string; code: string; geometry: PlotGeometry }) {
  const download = "data:application/geo+json;charset=utf-8," + encodeURIComponent(JSON.stringify({
    type: "FeatureCollection",
    features: [{ type: "Feature", properties: { code }, geometry }],
  }));
  return <details className="column-menu plot-more">
    <summary aria-label="การทำงานเพิ่มเติม" title="การทำงานเพิ่มเติม"><Ellipsis size={16} /></summary>
    <div><Link className="work-link" href={href}>เปิดในแผนที่</Link><a className="work-link" href={download} download={code + ".geojson"}>ดาวน์โหลดขอบแปลง</a></div>
  </details>;
}

export const detailTabs = { evidence: "หลักฐาน Forestix", imagery: "ภาพก่อน–หลัง", history: "ประวัติ" };
export type DetailTab = keyof typeof detailTabs;
export function PlotTabs({ tab, geometry, evidenceId, history, code, id, seasonId, canRefresh }: {
  tab: DetailTab; geometry: PlotGeometry; evidenceId?: string | null; history: React.ReactNode; code: string;
  id: string; seasonId?: string; canRefresh: boolean;
}) {
  const [selected, setSelected] = useState<DetailTab>(tab);
  const [expanded, setExpanded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const src = evidenceId ? "/api/evidence/" + evidenceId : undefined;
  return <section className="work-panel plot-tabs" id="evidence">
    <div className="tab-list" role="tablist" aria-label="หลักฐานและประวัติแปลง">
      {Object.entries(detailTabs).map(([key, label]) => <button type="button" key={key} id={"tab-" + key} role="tab"
        aria-selected={key === selected} aria-controls="plot-tab-panel" tabIndex={key === selected ? 0 : -1}
        onKeyDown={(event) => {
          const tabs = Object.keys(detailTabs) as DetailTab[];
          const i = tabs.indexOf(selected);
          const next = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
          if (next === undefined) return;
          event.preventDefault();
          setSelected(tabs[next]); document.getElementById("tab-" + tabs[next])?.focus();
        }}
        onClick={() => setSelected(key as DetailTab)}>{label}</button>)}
    </div>
    <div className="tab-content" id="plot-tab-panel" role="tabpanel" aria-labelledby={"tab-" + selected} tabIndex={0}>
      {selected === "history" && history}
      {selected === "imagery" && <>
        <SentinelComparison id={id} seasonId={seasonId} canRefresh={canRefresh} />
        <details className="sentinel-context" onToggle={(event) => setContextOpen(event.currentTarget.open)}>
          <summary>ภาพบริบท EOX</summary>
          {contextOpen && <ContextImagery geometry={geometry} />}
        </details>
      </>}
      {selected === "evidence" && (src && !imageError ? <>
        <div className="evidence-toolbar"><span>กราฟสัญญาณดาวเทียมจากผลวิเคราะห์</span><div className="work-actions">
          <Button size="icon" variant="outline" title="ขยายหลักฐาน" aria-label="ขยายหลักฐาน" onClick={() => setExpanded(true)}><Expand /></Button>
          <Button asChild size="icon" variant="outline"><a href={src} download={code + "-evidence.svg"} aria-label="ดาวน์โหลดหลักฐาน SVG" title="ดาวน์โหลดหลักฐาน SVG"><Download /></a></Button>
        </div></div>
        <button className="evidence-image" onClick={() => setExpanded(true)} title="คลิกเพื่อขยายกราฟ">
          {/* eslint-disable-next-line @next/next/no-img-element -- sanitized, session-scoped SVG */}
          <img src={src} alt={"กราฟหลักฐาน Forestix ของ " + code} onError={() => setImageError(true)} />
        </button>
      </> : <EmptyState icon={Images} title={imageError ? "โหลดหลักฐาน Forestix ไม่ได้" : "ยังไม่มีไฟล์หลักฐาน Forestix"}
        body={imageError ? "ลองโหลดไฟล์อีกครั้ง" : "ผลวิเคราะห์ล่าสุดของแปลงนี้ไม่มีไฟล์หลักฐานแนบ"}
        action={imageError && <Button variant="outline" onClick={() => setImageError(false)}>ลองใหม่</Button>} />)}
    </div>
    <Dialog open={expanded} onOpenChange={setExpanded}><DialogContent className="evidence-dialog">
      <DialogTitle>หลักฐาน Forestix · {code}</DialogTitle><DialogDescription>กราฟสัญญาณจากผลวิเคราะห์แปลง</DialogDescription>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element -- sanitized, session-scoped SVG
        <img src={src} alt={"กราฟหลักฐาน Forestix ของ " + code} />)}
    </DialogContent></Dialog>
  </section>;
}
