"use client";

import { Images, MoveHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Map as LibreMap } from "maplibre-gl";
import { EmptyState } from "@/components/empty-state";
import type { PlotGeometry } from "@/shared/domain";
import { afterYear, beforeYear, baseStyle, collection, feature, fitGeometry, satelliteSource } from "./map-style";

export default function ContextImagery({ geometry }: { geometry: PlotGeometry }) {
  const before = useRef<HTMLDivElement>(null);
  const after = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing">("loading");
  const [split, setSplit] = useState(50);
  const [retry, setRetry] = useState(0);
  const failed = status === "missing";
  useEffect(() => {
    if (failed || !before.current || !after.current) return;
    let cancelled = false;
    let remaining = 2;
    const maps: LibreMap[] = [];
    const missing = () => {
      if (!cancelled) setStatus("missing");
    };
    const timeout = window.setTimeout(missing, 14000);
    try {
      for (const [node, year] of [[before.current, beforeYear], [after.current, afterYear]] as const) {
        const imagery = new LibreMap({
          container: node, interactive: false, attributionControl: false, trackResize: false,
          style: { ...baseStyle, sources: {
            imagery: satelliteSource(year), footprint: { type: "geojson", data: collection([feature(geometry)]) },
          }, layers: [
            ...baseStyle.layers, { id: "imagery", type: "raster", source: "imagery", paint: { "raster-fade-duration": 0 } },
            { id: "footprint", type: "line", source: "footprint", paint: { "line-color": "#FFFFFF", "line-width": 2 } },
          ] },
          minZoom: 6, maxZoom: 19,
        });
        maps.push(imagery);
        let sawTile = false;
        imagery.on("sourcedata", (event) => {
          if (event.sourceId === "imagery" && event.tile && event.tile.state === "loaded") sawTile = true;
        });
        imagery.on("error", missing);
        fitGeometry(imagery, [geometry], { maxZoom: 15, animate: false, padding: 80 });
        imagery.on("idle", function check() {
          if (!sawTile) return;
          imagery.off("idle", check);
          if (!--remaining && !cancelled) { window.clearTimeout(timeout); setStatus("ready"); }
        });
      }
    } catch { missing(); }
    const resize = new ResizeObserver(() => maps.forEach((map) => {
      map.resize(); fitGeometry(map, [geometry], { maxZoom: 15, animate: false, padding: 80 });
    }));
    resize.observe(before.current);
    return () => { cancelled = true; window.clearTimeout(timeout); resize.disconnect(); maps.forEach((map) => map.remove()); };
  }, [geometry, retry, failed]);

  if (status === "missing") return <EmptyState icon={Images} title="ไม่มีภาพดาวเทียมก่อน–หลังที่ยืนยันได้สำหรับแปลงนี้"
    body="โหลดภาพ EOX ของพื้นที่นี้ไม่ครบทั้งสองช่วงเวลา"
    action={<button className="work-link" onClick={() => { setStatus("loading"); setRetry((n) => n + 1); }}>ลองโหลดภาพอีกครั้ง</button>} />;
  return <div className="context-imagery">
    <p className="muted">ภาพบริบท ไม่ใช่หลักฐานจากโมเดล</p>
    <div className="image-compare" data-ready={status === "ready" || undefined}>
      <div ref={before} className="compare-layer" /><div ref={after} className="compare-layer" style={{ clipPath: `inset(0 0 0 ${split}%)` }} />
      {status === "loading" ? <div className="map-loading" role="status">กำลังโหลดภาพ EOX…</div> : <>
        <span className="compare-label left">ก่อน · {beforeYear}</span><span className="compare-label right">หลัง · {afterYear}</span>
        <div className="compare-divider" style={{ left: split + "%" }}><MoveHorizontal size={18} /></div>
        <input type="range" min="0" max="100" value={split} aria-label="เลื่อนเปรียบเทียบภาพดาวเทียมก่อนและหลัง" onChange={(event) => setSplit(+event.target.value)} />
      </>}
    </div>
    <small className="context-credit"><a className="work-link" href="https://s2maps.eu" target="_blank" rel="noreferrer">Sentinel-2 cloudless · EOX IT Services GmbH</a>
      {" · Contains modified Copernicus Sentinel data "}{beforeYear} / {afterYear}
      {" · "}<a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" className="work-link" target="_blank" rel="noreferrer">CC BY-NC-SA 4.0</a></small>
  </div>;
}
