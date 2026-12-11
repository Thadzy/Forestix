"use client";

import { Crosshair, FileUp, Layers3, MapPin, Pencil, Plus, Ruler, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Map as LibreMap } from "maplibre-gl";
import type { PlotGeometry } from "@/shared/domain";
import { dateOnly } from "@/shared/dates";
import { districtLabel, outsideNanWarning, provenanceLabels, type ColorMode, type MapOverlap, type MapPlot, statusFor, statuses, statusValue, quantity, percent, url } from "@/shared/monitoring";
import type { plotPanel } from "@/server/plots/monitoring";
import { plotGeometry } from "@/server/geo/geometry";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { UploadLandDocumentDialog } from "@/components/land-documents/upload-dialog";
import { api, json, message } from "./api";
import { BusyButton, ErrorState, Toast, type Notice } from "./feedback";
import { ColorPicker, Legend, MapCanvas } from "./map-shared";
import type { View } from "./map-canvas";
import { fitGeometry } from "./map-style";
import { type FarmOption, type GeometryWarning, OverlapWarnings, PlotForm, UploadForm } from "./map-forms";
import { AnalysisAction } from "./plot-actions";
import { KeyValues, QuotaBar, StatusChip } from "./ui";

import { SyntheticContact } from "../synthetic-contact";
import { PlotRisk } from "./plot-risk";

type Panel = Awaited<ReturnType<typeof plotPanel>>;
type Session = ReturnType<typeof import("./drawing").drawing>;
type Draft = { geometry: PlotGeometry; areaRai: number; outsideNan: boolean; overlaps: GeometryWarning[]; edit?: { id: string; version: number } };
type Mode = "draw" | "edit" | "measure" | null;

function findView(params: URLSearchParams): View | undefined {
  const c = (params.get("c") ?? "").split(",").map(Number);
  const zoom = Number(params.get("z"));
  return c.length === 2 && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 85 && zoom >= 6 && zoom <= 19
    ? { center: [c[0], c[1]], zoom } : undefined;
}

function mapUrl(updates: Record<string, string | null>) {
  const target = new URL(window.location.href);
  for (const [key, value] of Object.entries(updates)) {
    if (value === null) target.searchParams.delete(key);
    else target.searchParams.set(key, value);
  }
  window.history.replaceState(null, "", target);
}

function searchMatches(text: string, query: string) {
  return query.toLowerCase().trim().split(/\s+/).every((part) => {
    const words = text.toLowerCase().split(/\s+/);
    if (words.some((word) => word.includes(part))) return true;
    return part.length >= 3 && words.some((word) => {
      let i = 0;
      for (const character of word) if (character === part[i]) i++;
      return i === part.length;
    });
  });
}

function km(points: [number, number][]) {
  const rad = Math.PI / 180;
  return points.slice(1).reduce((total, [x, y], i) => {
    const [a, b] = points[i];
    const chord = Math.sin((y - b) * rad / 2) ** 2 + Math.cos(y * rad) * Math.cos(b * rad) * Math.sin((x - a) * rad / 2) ** 2;
    return total + 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(chord)));
  }, 0);
}

export function MonitorMap({ plots, intersections, farmers, seasons, seasonId, seasonCode, initialQuery, canEdit, canAnalyze, canSearchReference }: {
  plots: MapPlot[]; intersections: MapOverlap[]; farmers: FarmOption[]; seasons: FarmOption[]; seasonId?: string; seasonCode?: string;
  initialQuery: string; canEdit: boolean; canAnalyze: boolean; canSearchReference: boolean;
}) {
  const map = useRef<LibreMap | null>(null);
  const session = useRef<Session | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const initialParams = useMemo(() => new URLSearchParams(initialQuery), [initialQuery]);
  const initialView = findView(initialParams);
  const find = (key: string | null) => plots.find((plot) => plot.id === key || plot.code === key);
  const [selection, setSelection] = useState<string | null>(() => find(initialParams.get("plot"))?.id ?? null);
  const [mapReady, setMapReady] = useState(false);
  const [panel, setPanel] = useState<Panel>();
  const [panelError, setPanelError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [layers, setLayers] = useState<boolean>();
  const [panelShown, setPanelShown] = useState(true);
  const [color, setColor] = useState<ColorMode>("model");
  const [satellite, setSatellite] = useState(false);
  const [showPlots, setShowPlots] = useState(true);
  const [showOverlap, setShowOverlap] = useState(true);
  const [district, setDistrict] = useState("");
  const [status, setStatus] = useState("");
  const [origin, setOrigin] = useState("");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searched, setSearched] = useState<{ query: string; ids: string[] }>();
  const [tool, setTool] = useState<Mode>(null);
  const [measure, setMeasure] = useState<[number, number][]>([]);
  const [draft, setDraft] = useState<Draft>();
  const [upload, setUpload] = useState(false);
  const [preview, setPreview] = useState<PlotGeometry[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [warnings, setWarnings] = useState<GeometryWarning[]>([]);
  const [ring, setRing] = useState<string>();
  const [importJob, setImportJob] = useState<string>();
  const selected = plots.find(({ id }) => id === selection);
  const hasFarmer = !!panel?.plot.farmer && farmers.some((farmer) => farmer.id === panel.plot.farmer?.id);
  const districts = useMemo(() => [...new Set(plots.map((row) => row.district))].sort(), [plots]);
  const visible = useMemo(() => plots.filter((plot) => (!district || plot.district === district)
    && (!status || statusValue(plot, color) === status) && (!origin || plot.provenance === origin)), [plots, district, status, color, origin]);
  const overlaps = useMemo(() => {
    if (!showOverlap) return [];
    const allowed = new Set(visible.map(({ id }) => id));
    return intersections.filter(({ a, b }) => allowed.has(a) && allowed.has(b));
  }, [showOverlap, visible, intersections]);
  const referenceMatches = searched?.query === query ? searched.ids : [];
  const matches = query.trim() ? visible.filter((row) => referenceMatches.includes(row.id)
    || searchMatches([row.code, row.farmer?.code, row.farmer?.name].join(" "), query)).slice(0, 8) : [];
  useEffect(() => {
    if (!canSearchReference || !searchOpen || !query.trim() || query.trim().length > 80) return;
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      api<{ plots: { id: string }[] }>(url("/api/search", { q: query.trim() }), { signal: abort.signal })
        .then(({ plots }) => setSearched({ query, ids: plots.map(({ id }) => id) })).catch(() => {});
    }, 180);
    return () => { window.clearTimeout(timer); abort.abort(); };
  }, [canSearchReference, query, searchOpen]);
  const refresh = useCallback(() => { setRevision((count) => count + 1); router.refresh(); }, [router]);

  useEffect(() => {
    if (!selection) return;
    const abort = new AbortController();
    api<Panel>(url("/api/plots/" + selection + "/panel", { seasonId }), { signal: abort.signal }).then((value) => {
      if (!abort.signal.aborted) { setPanel(value); setPanelError(false); }
    }).catch(() => { if (!abort.signal.aborted) setPanelError(true); });
    return () => abort.abort();
  }, [selection, seasonId, revision]);
  useEffect(() => () => { session.current?.draw.stop(); session.current = null; }, []);

  const zoomTo = useCallback((geometry: PlotGeometry) => {
    const instance = map.current;
    if (!instance) return;
    instance.resize();
    fitGeometry(instance, [geometry]);
  }, []);
  function select(id: string | null, zoom = false) {
    if (tool || busy) return;
    const compact = window.matchMedia("(max-width: 1023px)").matches;
    setPanelError(false);
    if (id !== selection) { setPanel(undefined); setWarnings([]); }
    if (id) {
      setPanelShown(true);
      if (compact) setLayers(false);
    }
    setSelection(id);
    const plot = plots.find((row) => row.id === id);
    mapUrl({ plot: plot?.code ?? id });
    if (plot && (zoom || compact)) requestAnimationFrame(() => zoomTo(plot.geometry));
  }
  function exitTool() {
    session.current?.draw.stop();
    session.current = null;
    setTool(null);
    setRing(undefined);
    setMeasure([]);
  }
  async function checkGeometry(geometry: PlotGeometry, edit?: Draft["edit"]) {
    setBusy(true);
    try {
      if (!plotGeometry.safeParse(geometry).success) throw new Error("invalid");
      const check = await api<{ areaRai: number; outsideNan: boolean; overlaps: GeometryWarning[] }>("/api/plots/overlap", json("POST", { geometry, plotId: edit?.id }));
      setDraft({ ...check, geometry, edit });
      setPreview([geometry]);
    } catch (fault) {
      setNotice({ text: fault instanceof Error && fault.message === "invalid"
        ? "ขอบแปลงต้องอยู่ในประเทศไทย มีพื้นที่ และไม่มีเส้นตัดกัน" : message(fault), error: true });
    } finally {
      setBusy(false);
      if (!edit) exitTool();
    }
  }
  async function start(kind: "draw" | "edit") {
    if (!map.current) return;
    const instance = map.current;
    exitTool();
    setBusy(true);
    try {
      const { drawing } = await import("./drawing");
      if (map.current !== instance) return;
      const original = kind === "edit" ? selected?.geometry : undefined;
      if (original) zoomTo(original);
      session.current = drawing(instance, original, (geometry) => { void checkGeometry(geometry); });
      setRing(session.current.rings?.[0]?.id);
      setTool(kind);
      setLayers(false);
      setPanelShown(false);
    } catch { setNotice({ text: "เปิดเครื่องมือวาดขอบแปลงไม่ได้", error: true }); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    const onPop = () => {
      const params = new URLSearchParams(location.search);
      const key = params.get("plot");
      setPanel(undefined);
      setPanelError(false);
      setSelection(plots.find(({ id, code }) => key === id || key === code)?.id ?? null);
      const view = findView(params);
      if (view) map.current?.jumpTo(view);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [plots]);
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (event.defaultPrevented || (event.target as HTMLElement).closest("input,textarea,select,[contenteditable], [role=dialog]")) return;
      if (event.key === "/" && !tool) { event.preventDefault(); setLayers(true); requestAnimationFrame(() => searchRef.current?.focus()); }
      if (event.key === "Escape" && !busy) {
        if (tool) exitTool();
        else if (selection) { setSelection(null); setPanel(undefined); setWarnings([]); mapUrl({ plot: null }); }
        else setLayers(false);
      }
      if (event.key.toLowerCase() === "f") { event.preventDefault(); if (map.current) fitGeometry(map.current, visible.map(({ geometry }) => geometry)); }
      if (event.target !== map.current?.getCanvas() && (event.key === "+" || event.key === "-")) {
        if (event.key === "+") map.current?.zoomIn(); else map.current?.zoomOut();
      }
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [tool, busy, selection, visible]);

  const closeDraft = () => { setDraft(undefined); setPreview([]); };
  const plotTools = canEdit && <>
    <BusyButton disabled={!mapReady || !!tool} busy={busy && !tool} onClick={() => void start("draw")}><Plus />วาดแปลง</BusyButton>
    <UploadLandDocumentDialog plots={plots} selectedId={selected?.id} disabled={!!tool || busy}
      onUploaded={() => setNotice({ text: "ส่งหลักฐานแล้ว" })} />
  </>;
  return <div className="monitor-layout" data-layers={layers === undefined ? "auto" : String(layers)} data-panel={selection && panelShown ? "open" : "closed"}>
    <div className="map-touch-toolbar" role="group" aria-label="เครื่องมือแผนที่">
      <Button size="icon" variant="outline" title="ชั้นข้อมูลและตัวกรอง" aria-label="ชั้นข้อมูลและตัวกรอง"
        aria-controls="map-layers" aria-expanded={layers === true} disabled={!!tool} onClick={() => {
          setLayers(layers !== true);
          setPanelShown(false);
        }}><Layers3 /></Button>
      {plotTools}
    </div>
    <div className="monitor-map">
      <MapCanvas plots={showPlots ? visible : []} overlaps={overlaps} preview={preview} mode={color} satellite={satellite}
        selected={selection} initial={initialView} focus={selected?.geometry} navigation editing={tool === "edit" || tool === "draw"}
        measure={measure} onMeasure={tool === "measure" ? (point) => setMeasure((points) => [...points, point]) : undefined}
        onReady={(instance) => { map.current = instance; setMapReady(!!instance); }}
        onSelect={(id) => select(id)} onMove={({ center, zoom }) => mapUrl({ c: center.map((number) => number.toFixed(5)).join(","), z: zoom.toFixed(2) })}
        onBasemapError={(failedSatellite) => {
          if (failedSatellite) { setSatellite(false); setNotice({ text: "โหลดภาพดาวเทียมไม่ได้ กลับไปใช้แผนที่พื้นฐาน", error: true }); }
        }} />
      <div className="map-controls">
        <Button size="icon" variant="outline" title="แสดงทุกแปลง (F)" aria-label="แสดงทุกแปลง" disabled={!mapReady} onClick={() => {
          if (map.current) fitGeometry(map.current, visible.map(({ geometry }) => geometry));
        }}><Crosshair /></Button>
        <Button size="icon" variant="outline" title="วัดระยะ" aria-label="วัดระยะ" aria-pressed={tool === "measure"} disabled={!mapReady || tool === "edit" || tool === "draw"}
          onClick={() => { if (tool === "measure") exitTool(); else setTool("measure"); }}><Ruler /></Button>
      </div>
      <div className="map-panel-toggles">
        {layers === false && <Button className="map-desktop-layers" size="icon" variant="outline" title="ชั้นข้อมูลและตัวกรอง"
          aria-label="ชั้นข้อมูลและตัวกรอง" aria-controls="map-layers" onClick={() => setLayers(true)}><Layers3 /></Button>}
        {selection && !panelShown && !tool && <Button variant="outline" onClick={() => {
          if (window.matchMedia("(max-width: 1023px)").matches) setLayers(false);
          setPanelShown(true);
        }}><MapPin />แปลงที่เลือก</Button>}
      </div>
      {!visible.length && !tool && <div className="map-empty-note">ไม่พบแปลงตามตัวกรอง</div>}
      <Legend mode={color} />
      {tool && <div className="map-tool-bar">
        {tool === "draw" && <span>แตะแผนที่เพื่อวางจุด แล้วแตะจุดแรกหรือกด Enter เพื่อปิดขอบ</span>}
        {tool === "edit" && <><span>ลากจุดเพื่อแก้ขอบแปลง</span>
          {session.current?.rings && session.current.rings.length > 1 && <select className="field" aria-label="วงขอบแปลง" value={ring}
            onChange={(event) => { session.current?.draw.selectFeature(event.target.value); setRing(event.target.value); }}>
            {session.current.rings.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
          </select>}
          <BusyButton busy={busy} onClick={() => {
            const geometry = session.current?.geometry?.();
            if (geometry && panel) void checkGeometry(geometry, { id: panel.plot.id, version: panel.plot.version });
          }}>ตรวจและบันทึก</BusyButton></>}
        {tool === "measure" && <span>{measure.length < 2 ? "คลิกจุดเริ่มและจุดถัดไปบนแผนที่" : `ระยะทาง ${quantity(km(measure), 2)} กม.`}</span>}
        <Button variant="outline" disabled={busy} onClick={exitTool}>{tool === "measure" ? "ล้างการวัด" : "ยกเลิก"}</Button>
      </div>}
    </div>

    <aside id="map-layers" className="layers-panel" aria-label="ชั้นข้อมูลและตัวกรองแผนที่">
      <div className="map-panel-title"><h2>ชั้นข้อมูล</h2><button className="icon-button" aria-label="ปิดชั้นข้อมูล" title="ปิดชั้นข้อมูล" onClick={() => setLayers(false)}><X /></button></div>
      <div className="map-panel-content">
        <div className="map-search">
          <div className="search-field"><Search aria-hidden="true" /><input aria-label="ค้นหา Plot ID หรือเกษตรกร" ref={searchRef}
            placeholder="ค้นหา Plot ID / เกษตรกร" className="field" value={query} onFocus={() => setSearchOpen(true)}
            onChange={(event) => { setQuery(event.target.value); setSearchOpen(true); }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && matches.length) { select(matches[0].id, true); setSearchOpen(false); setLayers(undefined); }
              if (event.key === "Escape") { setSearchOpen(false); searchRef.current?.blur(); }
            }} /></div>
          {query.trim() && searchOpen && <div className="map-search-results">
            {matches.length ? matches.map((item) => <button key={item.id} onClick={() => {
              select(item.id, true); setSearchOpen(false);
            }}><code>{item.code}</code><small>{item.farmer?.name}</small></button>) : <p className="muted">ไม่พบแปลงหรือเกษตรกร</p>}
          </div>}
        </div>
        <fieldset className="map-options"><legend>แผนที่พื้นหลัง</legend>
          <label><input type="radio" name="basemap" checked={!satellite} onChange={() => setSatellite(false)} />แผนที่</label>
          <label><input type="radio" name="basemap" checked={satellite} onChange={() => setSatellite(true)} />ดาวเทียม (EOX)</label>
        </fieldset>
        <fieldset className="map-options"><legend>ชั้นข้อมูลที่แสดง</legend>
          <label><input type="checkbox" checked={showPlots} onChange={(event) => setShowPlots(event.target.checked)} />ขอบแปลง</label>
          <ColorPicker value={color} change={(value) => { setColor(value); setStatus(""); }} />
          <label><input type="checkbox" checked={showOverlap} onChange={(event) => setShowOverlap(event.target.checked)} />พื้นที่ทับซ้อน
            <span className="mono ml-auto">{quantity(overlaps.length, 0)}</span></label>
        </fieldset>
        <div className="work-form map-filters"><h3>ตัวกรอง</h3>
          <label>สถานะ<select className="field" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">ทุกสถานะ</option>{Object.keys(statuses[color]).filter((key) => key !== "CRITICAL").map((key) => <option key={key} value={key}>{statusFor(color, key)[0]}</option>)}
          </select></label>
          <label>อำเภอ<select className="field" value={district} onChange={(event) => setDistrict(event.target.value)}>
            <option value="">ทุกอำเภอ</option>{districts.map((name) => <option key={name} value={name}>{districtLabel(name)}</option>)}
          </select></label>
          <label>แหล่งข้อมูล<select className="field" value={origin} onChange={(event) => setOrigin(event.target.value)}>
            <option value="">ทุกแหล่งข้อมูล</option>{Object.entries(provenanceLabels).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select></label>
          <small><span className="mono">{quantity(visible.length, 0)}</span> แปลงที่ตรงกับตัวกรอง</small>
          {(status || district || origin) && <Button variant="ghost" onClick={() => { setStatus(""); setDistrict(""); setOrigin(""); }}>ล้างตัวกรอง</Button>}
        </div>
        {canEdit && <div className="map-edit-actions">
          <div className="map-desktop-plot-tools">{plotTools}</div>
          <Button variant="outline" disabled={!mapReady || !!tool || busy} onClick={() => setUpload(true)}><FileUp />อัปโหลด GeoJSON</Button>
        </div>}
      </div>
    </aside>

    {selection && panelShown && <aside className="map-plot-panel" aria-label="ข้อมูลแปลงที่เลือก">
      <div className="map-panel-title"><h2 className="mono">{selected?.code ?? panel?.plot.code ?? "ข้อมูลแปลง"}</h2>
        {panel && <Button className="map-panel-detail-link" asChild variant="outline"><Link href={url("/plots/" + panel.plot.id, { season: seasonCode })}>เปิดหน้าแปลง</Link></Button>}
        <button className="icon-button" aria-label="ปิดข้อมูลแปลง" title="ปิดข้อมูลแปลง" disabled={busy || !!tool} onClick={() => select(null)}><X /></button></div>
      <div className="map-panel-content">
        {panelError ? <ErrorState id="PLOT-PANEL" retry={() => { setPanelError(false); refresh(); }}>โหลดข้อมูลแปลงไม่ได้</ErrorState>
          : !panel ? <div className="work-skeleton map-panel-skeleton" aria-label="กำลังโหลดข้อมูลแปลง" />
          : <>
            <div className="status-group">
              <StatusChip kind="model" value={panel.plot.modelStatus} prefix="ผลโมเดล" />
              <StatusChip kind="final" value={panel.plot.finalVerifiedStatus} prefix="ผลตรวจแปลง" />
              <StatusChip kind="eligibility" value={panel.plot.procurementEligibility} prefix="สิทธิ์รับซื้อ" />
              <StatusChip kind="risk" value={panel.plot.risk?.level} />
            </div>
            {panel.outsideNan && <p className="work-warning">{outsideNanWarning}</p>}
            <OverlapWarnings overlaps={warnings.length ? warnings : panel.overlaps} />
            <KeyValues rows={[["พื้นที่", quantity(panel.plot.areaRai) + " ไร่"], ["อำเภอ", districtLabel(panel.plot.district, panel.outsideNan)], ["เกษตรกร", panel.plot.farmer?.name],
              ["เบอร์ติดต่อ", panel.syntheticPhone && <SyntheticContact phone={panel.syntheticPhone} />]]} />
            <section><h3>ความเสี่ยง</h3><PlotRisk assessment={panel.assessment} modelStatus={panel.plot.modelStatus} /></section>
            <section><h3>ผลโมเดล Forestix</h3>
              {panel.modelReference && <KeyValues rows={[["Forestix ref", <code key="ref">{panel.modelReference}</code>]]} />}
              {panel.plot.stale && <p className="work-warning">ผลวิเคราะห์อาจไม่ตรง · ขอบแปลงถูกแก้หลังวิเคราะห์</p>}
              {panel.models[0]?.modelStatus ? <KeyValues rows={[
                ["ผลจำแนก", panel.models[0].modAClass], ["ความมั่นใจ", percent(panel.models[0].modAConf == null ? null : panel.models[0].modAConf * 100)],
                ["วันที่พบการเปลี่ยนแปลง", dateOnly(panel.models[0].breakDate)], ["เซนเซอร์", panel.models[0].triggerSensor],
                ["สัญญาณต่อเนื่อง", panel.models[0].persistencePassed == null ? null : panel.models[0].persistencePassed ? "ผ่าน" : "ไม่ผ่าน"],
              ]} /> : <small>ยังไม่มีผลวิเคราะห์ · ข้อมูลไม่พอ</small>}
            </section>
            {panel.quota && <section><h3>โควตาฤดูกาล</h3><QuotaBar value={panel.quota.utilizationPct} />
              <KeyValues rows={[["ใช้ไปสุทธิ", quantity(panel.quota.consumedKg) + " kg"], ["อนุมัติ", quantity(panel.quota.approvedKg) + " kg"]]} />
            </section>}
            {panel.models[0]?.evidenceId && <Link className="map-evidence-preview" href={url("/plots/" + panel.plot.id, { season: seasonCode, tab: "evidence" })}>
              {/* eslint-disable-next-line @next/next/no-img-element -- sanitized, session-scoped SVG */}
              <img src={"/api/evidence/" + panel.models[0].evidenceId} alt="กราฟหลักฐาน Forestix" /><span>เปิดหลักฐาน Forestix</span>
            </Link>}
            <div className="work-actions">
              <Button variant="outline" disabled={!selected} onClick={() => { if (selected) zoomTo(selected.geometry); }}>ซูมแปลง</Button>
              {canEdit && hasFarmer && selected && <Button variant="outline" disabled={!mapReady || busy || !!tool} onClick={() => void start("edit")}><Pencil />แก้ขอบแปลง</Button>}
              <AnalysisAction key={panel.plot.id} id={panel.plot.id} enabled={canAnalyze} initialJob={panel.job} cutoffDate={panel.cutoffDate}
                onComplete={refresh} short={!panel.plot.modelStatus} />
            </div>
          </>}
        {importJob && <small>งานนำเข้า <code>{importJob}</code></small>}
      </div>
    </aside>}

    {draft && <PlotForm draft={draft} close={closeDraft} farmers={farmers} seasons={seasons} seasonId={seasonId} districts={districts}
      onSave={({ id, code }, hits) => {
        closeDraft(); exitTool(); setSelection(id); setPanel(undefined); setPanelError(false); setPanelShown(true); setWarnings(hits);
        mapUrl({ plot: code }); setNotice({ text: draft.edit ? "บันทึกขอบแปลงแล้ว" : "ลงทะเบียนแปลงแล้ว" });
        refresh();
      }} />}
    {upload && <UploadForm close={() => { setUpload(false); setPreview([]); }} onImport={(count, job) => {
      setUpload(false); setPreview([]); setImportJob(job); refresh();
      setNotice({ text: `นำเข้า ${quantity(count, 0)} แปลงแล้ว · งาน ${job.slice(0, 8)}` });
    }} showGeometries={(geometries) => {
      setPreview(geometries);
      if (map.current && geometries.length) fitGeometry(map.current, geometries);
    }} />}
    {!plots.length && !canEdit && <div className="map-no-plots"><EmptyState title="ยังไม่มีแปลงในบัญชีนี้" /></div>}
    <Toast notice={notice} close={() => setNotice(null)} />
  </div>;
}
