import type { PlotGeometry } from "../../shared/domain";
import { plotBounds } from "../geo/geometry";

export type Grid = { bbox: [number, number, number, number]; width: number; height: number };

export function plotGrid(geometry: PlotGeometry): Grid {
  const { minLng, minLat, maxLng, maxLat } = plotBounds(geometry);
  const metersPerLat = 111_320;
  const metersPerLng = metersPerLat * Math.cos((minLat + maxLat) * Math.PI / 360);
  const padLng = Math.max(20 / metersPerLng, (maxLng - minLng) * 0.12);
  const padLat = Math.max(20 / metersPerLat, (maxLat - minLat) * 0.12);
  const bbox: Grid["bbox"] = [minLng - padLng, minLat - padLat, maxLng + padLng, maxLat + padLat]
    .map((value) => Number(value.toFixed(8))) as Grid["bbox"];
  const metersX = (bbox[2] - bbox[0]) * metersPerLng;
  const metersY = (bbox[3] - bbox[1]) * metersPerLat;
  const cell = Math.max(10, metersX / 256, metersY / 256);
  return { bbox, width: Math.ceil(metersX / cell), height: Math.ceil(metersY / cell) };
}

type Position = number[];
const polygons = (geometry: PlotGeometry) => geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;

function insideRing(x: number, y: number, ring: Position[]) {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [x0, y0] = ring[i - 1];
    const [x1, y1] = ring[i];
    if ((y0 > y) !== (y1 > y) && x < x0 + (x1 - x0) * (y - y0) / (y1 - y0)) inside = !inside;
  }
  return inside;
}

export function plotMask({ bbox: [west, south, east, north], width, height }: Grid, geometry: PlotGeometry) {
  const mask = new Uint8Array(width * height);
  const parts = polygons(geometry);
  for (let row = 0; row < height; row++) {
    const lat = north - (row + 0.5) / height * (north - south);
    for (let col = 0; col < width; col++) {
      const lng = west + (col + 0.5) / width * (east - west);
      if (parts.some(([shell, ...holes]) => insideRing(lng, lat, shell) && !holes.some((hole) => insideRing(lng, lat, hole)))) {
        mask[row * width + col] = 1;
      }
    }
  }
  return mask;
}

export function outlinePath({ bbox: [west, south, east, north], width, height }: Grid, geometry: PlotGeometry) {
  return polygons(geometry).flatMap((rings) => rings.map((ring) => "M" + ring.map(([lng, lat]) =>
    ((lng - west) / (east - west) * width).toFixed(3) + " " +
    ((north - lat) / (north - south) * height).toFixed(3)).join("L") + "Z")).join("");
}

export function ndviFromBands(red: Uint16Array, nir: Uint16Array, scl: Uint16Array, mask: Uint16Array, baseline: number) {
  const offset = baseline >= 4 ? 1000 : 0;
  return Float32Array.from(red, (value, i) => {
    if (!value || !nir[i] || !mask[i] || (scl[i] !== 4 && scl[i] !== 5 && scl[i] !== 6)) return NaN;
    const r = Math.max(0, value - offset);
    const n = Math.max(0, nir[i] - offset);
    return r + n > 0 ? (n - r) / (n + r) : NaN;
  });
}

export function compareNdvi(grid: Grid, geometry: PlotGeometry, before: Float32Array, after: Float32Array, threshold: number) {
  const { width, height } = grid;
  if (before.length !== width * height || after.length !== before.length) throw new Error("NDVI grid size mismatch");
  const insidePlot = plotMask(grid, geometry);
  let inside = 0, compared = 0, changed = 0;
  const path: string[] = [];
  for (let row = 0; row < height; row++) {
    let start = -1;
    for (let col = 0; col <= width; col++) {
      const i = row * width + col;
      let drop = false;
      if (col < width && insidePlot[i]) {
        inside++;
        if (Number.isFinite(before[i]) && Number.isFinite(after[i])) {
          compared++;
          drop = before[i] - after[i] >= threshold - 1e-7; // Float32 precision at the inclusive boundary.
        }
      }
      if (drop) {
        changed++;
        if (start < 0) start = col;
      } else if (start >= 0) {
        const length = col - start;
        path.push("M" + start + " " + row + "h" + length + "v1h-" + length + "Z");
        start = -1;
      }
    }
  }
  return {
    path: path.join(""), changed, compared, inside,
    changedPercent: compared ? changed * 100 / inside : null,
    coveragePercent: inside ? compared * 100 / inside : null,
  };
}
