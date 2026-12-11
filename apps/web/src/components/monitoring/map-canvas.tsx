"use client";

import { useEffect, useRef, useState } from "react";
import { Map as LibreMap, NavigationControl, Popup, ScaleControl, type GeoJSONSource, type MapMouseEvent, type MapSourceDataEvent } from "maplibre-gl";
import type { LineString, Point } from "geojson";
import type { PlotGeometry } from "@/shared/domain";
import { type ColorMode, type MapOverlap, type MapPlot, percent, quantity } from "@/shared/monitoring";
import { ErrorState } from "./feedback";
import { addWorkLayers, baseStyle, collection, feature, fitGeometry, monitoringSatelliteYear, overlapData, plotData, plotLayers, positron, satelliteSource } from "./map-style";

export type View = { center: [number, number]; zoom: number };
type Props = {
  plots: MapPlot[]; overlaps?: MapOverlap[]; preview?: PlotGeometry[];
  selected?: string | null; focus?: PlotGeometry; mode?: ColorMode; satellite?: boolean;
  navigation?: boolean; overview?: boolean; editing?: boolean; measure?: [number, number][]; initial?: View;
  onReady?: (map: LibreMap | null) => void; onSelect?: (id: string) => void;
  onMeasure?: (coordinate: [number, number]) => void; onMove?: (view: View) => void;
  onBasemapError?: (satellite: boolean) => void;
};

function state(map: LibreMap, id: string | null, key: string, value: boolean) {
  if (id) for (const source of ["plots", "plot-points"]) {
    if (map.getSource(source)) map.setFeatureState({ source, id }, { [key]: value });
  }
}

export default function MapCanvas(props: Props) {
  const node = useRef<HTMLDivElement>(null);
  const map = useRef<LibreMap | null>(null);
  const overlapPopup = useRef<Popup | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [retry, setRetry] = useState(0);
  const [fault, setFault] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [baseMissing, setBaseMissing] = useState(false);
  const [styleVersion, setStyleVersion] = useState(0);
  const { plots, overlaps, preview, selected, mode = "model", satellite, measure } = props;

  useEffect(() => {
    if (!node.current) return;
    const abort = new AbortController();
    let styleResolved = false;
    let instance: LibreMap;
    try {
      const initial = latest.current.initial;
      instance = new LibreMap({ container: node.current, style: baseStyle,
        center: initial?.center ?? [100.8, 18.8], zoom: initial?.zoom ?? 8.5, minZoom: 6, maxZoom: 19,
        pitchWithRotate: false, dragRotate: false, attributionControl: { compact: true } });
    } catch {
      setFault(true);
      return;
    }
    map.current = instance;
    const resize = new ResizeObserver(() => instance.resize());
    resize.observe(node.current);
    if (latest.current.navigation) {
      instance.addControl(new NavigationControl({ visualizePitch: false }), "top-right");
      instance.addControl(new ScaleControl({ unit: "metric" }), "bottom-right");
    }
    let didFit = false;
    let hovered: string | null = null;
    let baseFailed = false;
    const popup = new Popup({ closeButton: false, closeOnClick: false, className: "overlap-tooltip" });
    overlapPopup.current = popup;
    const markBaseError = () => {
      if (baseFailed) return;
      baseFailed = true;
      setBaseMissing(true);
      latest.current.onBasemapError?.(false);
    };

    instance.on("style.load", () => {
      const { overview, onReady } = latest.current;
      addWorkLayers(instance, overview);
      setStyleVersion((version) => version + 1);
      if (!styleResolved && !overview) return;
      onReady?.(instance);
      setLoaded(true);
      if (didFit) return;
      didFit = true;
      const { focus, plots, initial } = latest.current;
      if (!initial) fitGeometry(instance, focus ? [focus] : plots.map(({ geometry }) => geometry), {
        animate: false, maxZoom: overview ? 16 : focus ? 17 : 14,
      });
    });
    const basemapTimer = setTimeout(() => {
      styleResolved = true;
      abort.abort();
    }, 8000);
    fetch(positron, { signal: abort.signal })
      .then((res) => { if (!res.ok) throw new Error("basemap"); return res.json(); })
      .then((style) => {
        clearTimeout(basemapTimer);
        if (abort.signal.aborted) return;
        styleResolved = true;
        instance.setStyle(style, { diff: false });
      })
      .catch(() => {
        clearTimeout(basemapTimer);
        if (abort.signal.aborted && !styleResolved) return;
        styleResolved = true;
        markBaseError();
        instance.setStyle(baseStyle, { diff: false });
      });
    function hits(event: MapMouseEvent, layers: string[], tolerance = 0) {
      const { x, y } = event.point;
      return instance.queryRenderedFeatures([[x - tolerance, y - tolerance], [x + tolerance, y + tolerance]],
        { layers: layers.filter((layer) => instance.getLayer(layer)) });
    }
    function plotHit(event: MapMouseEvent) {
      const layers = [...plotLayers, "plot-hatch"];
      const exact = hits(event, layers)[0];
      return (exact ?? hits(event, layers, latest.current.overview ? 8 : 4)[0])?.properties?.id;
    }
    instance.on("click", (event) => {
      if (latest.current.onMeasure) {
        latest.current.onMeasure([event.lngLat.lng, event.lngLat.lat]);
        return;
      }
      if (latest.current.editing || !instance.getSource("plots")) return;
      const id = plotHit(event);
      if (typeof id === "string") latest.current.onSelect?.(id);
    });
    instance.on("mousemove", (event) => {
      if (latest.current.editing || latest.current.onMeasure || !instance.getSource("plots")) { popup.remove(); return; }
      const id = plotHit(event) ?? null;
      if (hovered !== id) {
        state(instance, hovered, "hover", false);
        state(instance, id, "hover", true);
        hovered = id;
      }
      const overlap = latest.current.overlaps?.length ? hits(event, ["overlap-fill"], 0.5)[0]?.properties : undefined;
      instance.getCanvas().style.cursor = id || overlap ? "pointer" : "";
      if (overlap) {
        popup.setLngLat(event.lngLat).setText(`ทับ ${overlap.codeA} ↔ ${overlap.codeB} · ${quantity(overlap.squareMeters / 1600)} ไร่ (${percent(overlap.percentA)} / ${percent(overlap.percentB)})`).addTo(instance);
      } else popup.remove();
    });
    instance.on("mouseout", () => { state(instance, hovered, "hover", false); hovered = null; instance.getCanvas().style.cursor = ""; popup.remove(); });
    instance.on("moveend", () => {
      if (!didFit) return;
      const center = instance.getCenter();
      latest.current.onMove?.({ center: [center.lng, center.lat], zoom: instance.getZoom() });
    });
    instance.on("error", (event) => {
      const source = (event as typeof event & { sourceId?: string }).sourceId;
      const error = String(event.error);
      if (source === "openmaptiles" || error.includes("openfreemap.org")) markBaseError();
    });
    return () => {
      clearTimeout(basemapTimer);
      styleResolved = false;
      abort.abort();
      latest.current.onReady?.(null);
      resize.disconnect();
      popup.remove();
      overlapPopup.current = null;
      instance.remove();
      map.current = null;
    };
  }, [retry]);

  useEffect(() => {
    const instance = map.current;
    if (!instance?.getSource("plots")) return;
    const data = plotData(plots, mode);
    (instance.getSource("plots") as GeoJSONSource).setData(data.polygons);
    (instance.getSource("plot-points") as GeoJSONSource).setData(data.dots);
    (instance.getSource("overlaps") as GeoJSONSource).setData(overlapData(overlaps ?? []));
    (instance.getSource("preview") as GeoJSONSource).setData(collection(preview?.map((geometry) => feature(geometry))));
  }, [plots, overlaps, preview, mode, styleVersion]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !selected) return;
    state(instance, selected, "selected", true);
    return () => { if (map.current === instance) state(instance, selected, "selected", false); };
  }, [selected, styleVersion]);

  useEffect(() => {
    overlapPopup.current?.remove();
  }, [overlaps]);

  useEffect(() => {
    const instance = map.current;
    const source = instance?.getSource("measure") as GeoJSONSource | undefined;
    if (!source) return;
    const points = measure ?? [];
    const features = points.map((coordinates) => feature<Point>({ type: "Point", coordinates }));
    const line = points.length > 1 ? [feature<LineString>({ type: "LineString", coordinates: points })] : [];
    source.setData(collection<Point | LineString>([...features, ...line]));
  }, [measure, styleVersion]);

  useEffect(() => {
    const instance = map.current;
    if (!instance?.getSource("plots")) return;
    if (!satellite && instance.getLayer("eox-satellite")) {
      instance.removeLayer("eox-satellite");
      instance.removeSource("eox-satellite");
    }
    if (!satellite) return;
    let failed = false;
    const fallback = () => {
      if (failed) return;
      failed = true;
      latest.current.onBasemapError?.(true);
    };
    const timer = window.setTimeout(fallback, 12000);
    const ready = (event: MapSourceDataEvent) => {
      if (event.sourceId === "eox-satellite" && event.tile?.state === "loaded") clearTimeout(timer);
    };
    const error = (event: { error: Error; sourceId?: string }) => {
      if (event.sourceId === "eox-satellite" || String(event.error).includes("maps.eox.at")) fallback();
    };
    instance.on("sourcedata", ready);
    instance.on("error", error);
    if (!instance.getSource("eox-satellite")) {
      instance.addSource("eox-satellite", satelliteSource(monitoringSatelliteYear));
      instance.addLayer({ id: "eox-satellite", type: "raster", source: "eox-satellite" }, "plot-fill");
    }
    return () => {
      clearTimeout(timer);
      instance.off("sourcedata", ready);
      instance.off("error", error);
    };
  }, [satellite, styleVersion]);

  return <div className="map-surface">
    <div ref={node} className="map-canvas" aria-label="แผนที่แปลง" data-ready={loaded && !fault ? "true" : undefined} />
    {!loaded && !fault && <div className="map-loading" role="status">กำลังโหลดแผนที่…</div>}
    {fault && <ErrorState id="MAP-WEBGL" retry={() => { setFault(false); setLoaded(false); setBaseMissing(false); setRetry((n) => n + 1); }}>เปิดแผนที่ไม่ได้</ErrorState>}
    {loaded && baseMissing && !satellite && <span className="map-source-warning">โหลดแผนที่พื้นหลังไม่ได้</span>}
  </div>;
}
