import type { CircleLayerSpecification, ExpressionSpecification, Map as LibreMap, StyleSpecification } from "maplibre-gl";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { statusFor, statusValue, type ColorMode, type MapOverlap, type MapPlot } from "@/shared/monitoring";
import type { PlotGeometry } from "@/shared/domain";

export const positron = "https://tiles.openfreemap.org/styles/positron";
export const beforeYear = 2018;
export const afterYear = 2025;
export const monitoringSatelliteYear = 2020;
export const plotLayers = ["plot-outline", "plot-dots", "plot-fill"];
const transparent = [0, 0, 0, 0];
export const mapPalette = {
  green: ["#2F8F57", "#1E6B3F"], amber: ["#D69E2E", "#8A5A00"],
  red: ["#C2362B", "#A31F16"], insufficient: ["#94A3B8", "#475569"],
};
export const feature = <G extends Geometry>(geometry: G, properties: Feature["properties"] = {}): Feature<G> => ({ type: "Feature", geometry, properties });
export const collection = <G extends Geometry>(features: Feature<G>[] = []): FeatureCollection<G> => ({ type: "FeatureCollection", features });
export const baseStyle: StyleSpecification = { version: 8, sources: {}, layers: [{ id: "neutral", type: "background", paint: { "background-color": "#EEF1F4" } }] };

export function satelliteSource(year: number) {
  return {
    type: "raster" as const, tileSize: 256, maxzoom: 14,
    tiles: [`https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-${year}_3857/default/g/{z}/{y}/{x}.jpg`],
    attribution: `<a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data ${year}) · <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener">CC BY-NC-SA 4.0</a>`,
  };
}

export function plotData(plots: MapPlot[], mode: ColorMode) {
  const props = (plot: MapPlot) => {
    const [, tone] = statusFor(mode, statusValue(plot, mode));
    const [fill, outline] = mapPalette[tone];
    return { id: plot.id, fill, outline, insufficient: tone === "insufficient", small: Number(plot.areaRai) < 3 };
  };
  return {
    polygons: collection(plots.map((plot) => feature(plot.geometry, props(plot)))),
    dots: collection(plots.map((plot) => feature({ type: "Point", coordinates: plot.centroid as number[] }, props(plot)))),
  };
}

export const overlapData = (overlaps: MapOverlap[]) => collection(overlaps.map(({ geometry, ...props }) => feature(geometry, props)));
const active = (state: string): ExpressionSpecification => ["boolean", ["feature-state", state], false];

function hatch(map: LibreMap, id: string, stroke: number[], base = transparent) {
  if (map.hasImage(id)) return;
  const size = 8;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    data.set((x + y) % size < 2 ? stroke : base, (y * size + x) * 4);
  }
  map.addImage(id, { width: size, height: size, data });
}

export function addWorkLayers(map: LibreMap, overview = false) {
  if (map.getSource("plots")) return;
  hatch(map, "no-result-hatch", [71, 85, 105, 210], [148, 163, 184, 145]);
  hatch(map, "overlap-hatch", [124, 58, 237, 130]);
  map.addSource("plots", { type: "geojson", data: collection(), promoteId: "id" });
  map.addSource("plot-points", { type: "geojson", data: collection(), promoteId: "id" });
  map.addSource("overlaps", { type: "geojson", data: collection() });
  map.addSource("preview", { type: "geojson", data: collection() });
  map.addSource("measure", { type: "geojson", data: collection() });
  const fillOpacity: ExpressionSpecification = ["case", active("selected"), .73, active("hover"), .62, .45];
  const minzoom = overview ? 13.5 : undefined;
  map.addLayer({ id: "plot-fill", source: "plots", type: "fill", minzoom, filter: ["==", ["get", "insufficient"], false],
    paint: { "fill-color": ["get", "fill"], "fill-opacity": fillOpacity } });
  map.addLayer({ id: "plot-hatch", source: "plots", type: "fill", minzoom, filter: ["==", ["get", "insufficient"], true],
    paint: { "fill-pattern": "no-result-hatch", "fill-opacity": ["case", active("selected"), 1, .8] } });
  map.addLayer({ id: "plot-outline", source: "plots", type: "line", minzoom,
    paint: { "line-color": ["case", active("selected"), "#0F172A", ["get", "outline"]],
      "line-width": ["case", active("selected"), 3, active("hover"), 2, 1.5] } });
  const dots: CircleLayerSpecification["paint"] = {
    "circle-color": ["get", "fill"],
    "circle-radius": ["case", active("selected"), overview ? 11 : 6, active("hover"), overview ? 10 : 5, overview ? 7 : 3.5],
    "circle-stroke-color": ["case", active("selected"), "#0F172A", "#fff"], "circle-stroke-width": 1.25,
  };
  map.addLayer({ id: "plot-dots", source: "plot-points", type: "circle", maxzoom: overview ? 15.5 : 15, paint: dots });
  map.addLayer({ id: "overlap-fill", source: "overlaps", type: "fill", paint: { "fill-color": "#7C3AED", "fill-opacity": .35 } });
  map.addLayer({ id: "overlap-hatch-layer", source: "overlaps", type: "fill", paint: { "fill-pattern": "overlap-hatch" } });
  map.addLayer({ id: "overlap-outline", source: "overlaps", type: "line",
    paint: { "line-color": "#7C3AED", "line-width": 2, "line-dasharray": [2, 2] } });
  map.addLayer({ id: "preview-fill", source: "preview", type: "fill", paint: { "fill-color": "#1D4E89", "fill-opacity": .12 } });
  map.addLayer({ id: "preview-line", source: "preview", type: "line", paint: { "line-color": "#1D4E89", "line-width": 2 } });
  map.addLayer({ id: "measure-line", source: "measure", type: "line", paint: { "line-color": "#0F172A", "line-width": 2, "line-dasharray": [2, 2] } });
  map.addLayer({ id: "measure-points", source: "measure", type: "circle", paint: { "circle-color": "#0F172A", "circle-radius": 4 } });
}

export function fitGeometry(map: LibreMap, geometries: PlotGeometry[], { animate = true, maxZoom = 17, padding = 48 } = {}) {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const shape of geometries) {
    const positions = shape.type === "Polygon" ? shape.coordinates.flat() : shape.coordinates.flat(2);
    for (const [lng, lat] of positions) {
      west = Math.min(lng, west); east = Math.max(lng, east);
      south = Math.min(lat, south); north = Math.max(lat, north);
    }
  }
  if (Number.isFinite(west)) {
    const inset = Math.min(padding, map.getContainer().clientHeight / 4, map.getContainer().clientWidth / 4);
    map.fitBounds([west, south, east, north], { padding: inset, maxZoom, duration: animate ? 500 : 0 });
  }
}
