import area from "@turf/area";
import intersect from "@turf/intersect";
import kinks from "@turf/kinks";
import type { Feature, FeatureCollection } from "geojson";
import { z } from "zod";
import type { PlotGeometry } from "../../shared/domain";

export function geometrySchema(bounds = { minLng: 97, maxLng: 106, minLat: 5, maxLat: 21 }) {
  const position = z.tuple([
    z.number().min(bounds.minLng).max(bounds.maxLng), z.number().min(bounds.minLat).max(bounds.maxLat),
  ]);
  const ring = z.array(position).min(4).max(5000).refine((points) => {
    if (points.length < 4) return false;
    const [x, y] = points[0];
    const last = points[points.length - 1];
    return x === last[0] && y === last[1];
  }, "วงขอบเขตต้องปิด");
  const polygon = z.array(ring).min(1).max(1250);
  return z.discriminatedUnion("type", [
    z.object({ type: z.literal("Polygon"), coordinates: polygon }),
    z.object({ type: z.literal("MultiPolygon"), coordinates: z.array(polygon).min(1).max(1250) }),
  ]).superRefine((geometry, ctx) => {
    const rings = geometry.type === "Polygon" ? geometry.coordinates : geometry.coordinates.flat();
    if (rings.reduce((total, points) => total + points.length, 0) > 5000) {
      ctx.addIssue({ code: "custom", message: "ขอบเขตแปลงต้องมีไม่เกิน 5,000 จุด" });
      return;
    }
    const components = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    if (!components.length || components.some((component) => !component.length || component.some((ring) => ring.length < 4))) return;
    const invalid = components.some(([outer, ...holes]) => {
      const shell: PlotGeometry = { type: "Polygon", coordinates: [outer] };
      if (!area(shell) || kinks(shell).features.length) return true;
      const holePolygons = holes.map((hole): PlotGeometry => ({ type: "Polygon", coordinates: [hole] }));
      return holePolygons.some((hole, index) =>
        !area(hole) || kinks(hole).features.length ||
        Math.abs(area(intersection(shell, hole) ?? empty) - area(hole)) > 0.001 ||
        holePolygons.slice(0, index).some((other) => intersection(hole, other) !== null));
    });
    if (invalid || kinks(geometry).features.length || area(geometry) <= 0) {
      ctx.addIssue({ code: "custom", message: "ขอบเขตแปลงตัดตัวเองหรือมีวงด้านในไม่ถูกต้อง" });
    }
  });
}

const empty: PlotGeometry = { type: "MultiPolygon", coordinates: [] };
export const plotGeometry = geometrySchema();
const feature = (geometry: PlotGeometry): Feature<PlotGeometry> => ({ type: "Feature", properties: {}, geometry });

function intersection(a: PlotGeometry, b: PlotGeometry) {
  const input: FeatureCollection<PlotGeometry> = { type: "FeatureCollection", features: [feature(a), feature(b)] };
  return intersect(input)?.geometry ?? null;
}

export function plotBounds(geometry: PlotGeometry) {
  const positions = geometry.type === "Polygon" ? geometry.coordinates.flat() : geometry.coordinates.flat(2);
  const lng = positions.map(([x]) => x);
  const lat = positions.map(([, y]) => y);
  return {
    minLng: Math.min(...lng), minLat: Math.min(...lat), maxLng: Math.max(...lng), maxLat: Math.max(...lat),
  };
}
export type Bounds = ReturnType<typeof plotBounds>;
export const boundColumns = (geometry: PlotGeometry) => {
  const { minLng, minLat, maxLng, maxLat } = plotBounds(geometry);
  // Round outwards to preserve candidate queries at the database precision.
  const lower = (v: number) => (Math.floor(v * 1e8) / 1e8).toFixed(8);
  const upper = (v: number) => (Math.ceil(v * 1e8) / 1e8).toFixed(8);
  return { minLng: lower(minLng), minLat: lower(minLat), maxLng: upper(maxLng), maxLat: upper(maxLat) };
};
export const areaRai = (geometry: PlotGeometry) => area(geometry) / 1600;
export const intersectsBounds = (a: Bounds, b: Bounds) =>
  a.minLng <= b.maxLng && a.maxLng >= b.minLng && a.minLat <= b.maxLat && a.maxLat >= b.minLat;

export function overlap(a: PlotGeometry, b: PlotGeometry) {
  const geometry = intersection(a, b);
  if (!geometry) return null;
  const squareMeters = area(geometry);
  if (squareMeters < 0.01) return null;
  const aArea = area(a);
  const bArea = area(b);
  return {
    geometry, squareMeters,
    percentA: Math.min(100, squareMeters / aArea * 100),
    percentB: Math.min(100, squareMeters / bArea * 100),
    duplicate: Math.abs(aArea - squareMeters) < 0.01 && Math.abs(bArea - squareMeters) < 0.01,
  };
}
