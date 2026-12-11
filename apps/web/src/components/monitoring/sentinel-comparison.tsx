"use client";

import { dateMonth, dateOnly } from "@/shared/dates";

import { Images, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { EmptyState } from "@/components/empty-state";
import { defaultNdviDrop, hasReviewableChange, type ImageryComparison, type ImageryMonth } from "@/shared/imagery";
import { percent } from "@/shared/monitoring";
import { api, json, message } from "./api";
import { BusyButton, ErrorState } from "./feedback";
import { ReviewAction } from "./plot-actions";

function SceneImage({ label, scene, grid, endpoint, changePath }: {
  label: string; scene: ImageryMonth; grid: ImageryComparison["grid"]; endpoint: string; changePath?: string;
}) {
  const clip = useId();
  const [failed, setFailed] = useState(false);
  const emptyTitles = {
    no_scene: "ไม่มีภาพที่ใช้ได้ในเดือนนี้",
    no_pixels: "ขอบแปลงเล็กเกินกว่ากริดภาพจะวัดได้",
    cloud: "ไม่มีภาพที่ใช้ได้ในเดือนนี้ (เมฆมาก)",
    no_data: "ไม่มีพิกเซลที่ใช้วัดได้ในแปลงสำหรับเดือนนี้",
  };
  const title = failed ? "โหลดไฟล์ภาพไม่ได้" : scene.reason && emptyTitles[scene.reason];

  return <figure className="sentinel-scene">
    <div className="sentinel-period"><strong>{label}</strong><time dateTime={scene.month}>{dateMonth(scene.month)}</time></div>
    {title ? <EmptyState icon={Images} title={title}
      body={scene.reason === "no_scene" ? "ไม่พบฉากภาพในแค็ตตาล็อกสำหรับแปลงและเดือนนี้" : undefined} /> : <>
      <div className="sentinel-raster" style={{ width: "min(100%, " + 300 * grid.width / grid.height + "px)" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- authenticated, bounded PNG already at the source grid size */}
        <img src={endpoint + "/" + scene.imageId} alt={"ภาพ Sentinel-2 ของแปลง " + label + " " + dateOnly(scene.date)}
          width={grid.width} height={grid.height} onError={() => setFailed(true)} />
        <svg viewBox={"0 0 " + grid.width + " " + grid.height} aria-hidden="true">
          <defs><clipPath id={clip}><path d={grid.outline} clipRule="evenodd" /></clipPath></defs>
          {changePath && <path className="sentinel-change-fill" clipPath={"url(#" + clip + ")"} d={changePath} />}
          <path className="sentinel-outline" d={grid.outline} vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      <figcaption>Sentinel-2 L2A · Microsoft Planetary Computer · <time dateTime={scene.date}>{dateOnly(scene.date)}</time> · <span>เมฆทั้งฉาก {percent(scene.cloud)}</span></figcaption>
    </>}
  </figure>;
}

type Selection = { before: string; after: string };
type Load = { selection?: Selection; method: "GET" | "POST" };
const initialLoad: Load = { method: "GET" };

export function SentinelComparison({ id, seasonId, canRefresh, allowRequest = true, initial, onPair }: {
  id: string; seasonId?: string; canRefresh: boolean; allowRequest?: boolean; initial?: Selection;
  onPair?: (pair: { beforeId: string; afterId: string } | undefined) => void;
}) {
  const router = useRouter();
  const endpoint = "/api/plots/" + id + "/imagery";
  const [load, setLoad] = useState<Load>(() => initial ? { ...initialLoad, selection: initial } : initialLoad);
  const [result, setResult] = useState<{ request: Load; data?: ImageryComparison; error?: string }>();
  const [showChange, setShowChange] = useState(true);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const query = load.selection && new URLSearchParams({
      before: load.selection.before, after: load.selection.after,
    });
    const url = endpoint + (query && load.method === "GET" ? "?" + query : "");
    const options = load.method === "POST" ? json("POST", { ...load.selection, seasonId }) : undefined;
    api<ImageryComparison>(url, { ...options, signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) {
        setResult({ request: load, data });
        onPair?.(data.before.imageId && data.after.imageId && data.before.date && data.after.date && data.before.date <= data.after.date
          ? { beforeId: data.before.imageId, afterId: data.after.imageId } : undefined);
        if (load.method === "POST") router.refresh();
      }
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setResult({ request: load, error: message(error) });
    });
    return () => controller.abort();
  }, [endpoint, load, onPair, router, seasonId]);

  function start(method: Load["method"], event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!form.current?.reportValidity()) return;
    const fields = new FormData(form.current);
    onPair?.(undefined);
    setLoad({ method, selection: {
      before: String(fields.get("before")), after: String(fields.get("after")),
    } });
  }

  const pending = result?.request !== load;
  const data = !pending ? result?.data : undefined;
  const error = !pending ? result?.error : undefined;
  const before = data?.before.month ?? load.selection?.before ?? result?.data?.before.month ?? "";
  const after = data?.after.month ?? load.selection?.after ?? result?.data?.after.month ?? "";
  const today = new Date().toISOString().slice(0, 7);
  const threshold = data?.threshold ?? result?.data?.threshold ?? defaultNdviDrop;
  const change = data?.change;
  const reason = data && change && hasReviewableChange(change) && data.before.date && data.after.date
    ? "NDVI ลดลง ≥ " + threshold.toFixed(2) + " ใน " + percent(change.changedPercent) + " ของพื้นที่แปลง · " +
      dateOnly(data.before.date) + " ถึง " + dateOnly(data.after.date) + " · ประเมินได้ " + percent(change.coveragePercent) : undefined;

  return <div className="sentinel-comparison" aria-busy={pending}>
    <form ref={form} className="sentinel-controls" onSubmit={(event) => start("GET", event)}>
      <label>เดือนก่อน<input key={"a" + before} className="field mono" type="month" name="before" min="2015-06" max={today} defaultValue={before} required /></label>
      <label>เดือนหลัง<input key={"b" + after} className="field mono" type="month" name="after" min="2015-06" max={today} defaultValue={after} required /></label>
      <p className="sentinel-note">เกณฑ์ NDVI <code>{threshold.toFixed(2)}</code></p>
      <div className="work-actions sentinel-actions">
        <BusyButton type="submit" busy={pending && load.method === "GET"} disabled={pending}>เปรียบเทียบ</BusyButton>
        {canRefresh && <BusyButton type="button" variant="outline" busy={pending && load.method === "POST"} disabled={pending} onClick={() => start("POST")}><RefreshCw />รีเฟรชภาพ</BusyButton>}
      </div>
    </form>
    {pending && <div className="sentinel-loading" role="status"><div className="work-skeleton" />กำลังโหลดภาพดาวเทียม…</div>}
    {error && <ErrorState id="SENTINEL" retry={() => setLoad({ ...load })}>{error}</ErrorState>}
    {data && <>
      {change && change.changedPercent !== null && <div className="sentinel-summary">
        <div><strong>พื้นที่ที่พบ NDVI ลดลง <span className="mono">{percent(change.changedPercent)}</span></strong>
          <small>เปรียบเทียบได้ {percent(change.coveragePercent)} ของพื้นที่แปลง</small></div>
        <label><input type="checkbox" checked={showChange} onChange={(event) => setShowChange(event.target.checked)} />แสดงพื้นที่เปลี่ยนแปลง</label>
      </div>}
      {change?.changedPercent === null && <p className="work-warning">ข้อมูลไม่พอ · ไม่มีพิกเซลในแปลงที่อ่านได้ตรงกันทั้งสองเดือน</p>}
      <div className="sentinel-scenes">
        <SceneImage key={"before:" + (data.before.imageId ?? data.before.month)} label="ก่อน" scene={data.before} grid={data.grid} endpoint={endpoint} />
        <SceneImage key={"after:" + (data.after.imageId ?? data.after.month)} label="หลัง" scene={data.after} grid={data.grid} endpoint={endpoint}
          changePath={showChange ? change?.path : undefined} />
      </div>
      {(data.before.imageId || data.after.imageId) && <>
        <ul className="sentinel-legend">
          <li><span className="sentinel-key bound" aria-hidden="true" />ขอบแปลง</li>
          {change && change.changedPercent !== null && <li><span className="sentinel-key drop" aria-hidden="true" />NDVI ลดลง ≥ <code>{threshold.toFixed(2)}</code></li>}
        </ul>
        <p className="sentinel-note muted">ภาพต้นฉบับ Sentinel-2 · ความละเอียด 10 ม./พิกเซล</p>
      </>}
      {change && change.changedPercent !== null && <p className="sentinel-note muted">ประมาณจากกริดภาพ พิกเซลที่มีเมฆ เงาเมฆ หรือข้อมูลไม่ครบไม่นับเป็นพื้นที่ที่พบการเปลี่ยนแปลง</p>}
      {canRefresh && allowRequest && reason && data.before.imageId && data.after.imageId &&
        <ReviewAction ids={[id]} seasonId={seasonId} label="ส่งเคสตรวจสอบ" initialReason={reason}
          imagery={{ beforeId: data.before.imageId, afterId: data.after.imageId }} onComplete={() => router.refresh()} link />}
    </>}
  </div>;
}
