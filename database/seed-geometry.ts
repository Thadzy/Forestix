import { readFile } from "node:fs/promises";
import path from "node:path";
import turfArea from "@turf/area";
import { z } from "zod";
import type { PlotGeometry } from "../apps/web/src/shared/domain";
import { mockPrediction } from "../apps/web/src/server/forestix/adapters";
import { cutoff, type ForestixResult } from "../apps/web/src/server/forestix/contracts";
import { intersectsBounds, plotBounds } from "../apps/web/src/server/geo/geometry";
import { fixtureDir, predictions } from "../apps/web/src/server/forestix/fixtures";
import { fixedRandom, syntheticPlotCount, type ScenarioPlan } from "./seed-scenarios";

export const seedId = (index: number) => String(index + 1).padStart(4, "0");
const position = z.tuple([z.number(), z.number()]);
const polygon = z.object({ type: z.literal("Polygon"), coordinates: position.array().min(4).array().min(1) });
const collection = z.object({
  type: z.literal("FeatureCollection"),
  features: z.array(z.object({
    properties: z.object({ plot_id: z.string(), label_class: z.enum(["G1", "G2", "G3", "G4"]) }),
    geometry: polygon,
  })),
});

// Simplified OSM road corridors for synthetic placement. Coordinates are not parcel boundaries.
const areas: { district: string; corridor: [number, number][] }[] = [
  { district: "Mae Charim", corridor: [
    [100.98189, 18.73557], [100.98765, 18.7317], [100.99206, 18.72974],
    [100.99748, 18.73091], [101.00411, 18.72852], [101.00823, 18.72733],
    [101.00902, 18.71696], [101.00661, 18.71103], [101.01385, 18.70793],
  ] },
  { district: "Pua", corridor: [
    [100.9097, 19.22911], [100.91185, 19.22147], [100.91312, 19.21954],
    [100.92351, 19.21925], [100.94647, 19.21928], [100.95284, 19.21953],
    [100.95754, 19.22637], [100.96683, 19.23346], [100.97655, 19.24016],
  ] },
  { district: "Tha Wang Pha", corridor: [
    [100.77379, 19.1333], [100.78577, 19.13497], [100.79103, 19.13571],
    [100.79963, 19.1318], [100.81336, 19.12288], [100.81019, 19.10975],
    [100.81616, 19.1048], [100.82519, 19.10183], [100.83601, 19.096],
  ] },
  { district: "Wiang Sa", corridor: [
    [100.7281, 18.61251], [100.73145, 18.61804], [100.73431, 18.62406],
    [100.73868, 18.62389], [100.74299, 18.60973], [100.74404, 18.59531],
    [100.74277, 18.56813], [100.75583, 18.54961], [100.76824, 18.53875],
  ] },
  { district: "Santi Suk", corridor: [
    [100.87713, 18.91716], [100.88596, 18.91857], [100.89652, 18.92726],
    [100.91294, 18.92416], [100.92599, 18.9237], [100.93358, 18.9165],
    [100.94348, 18.90543], [100.95544, 18.90907], [100.96441, 18.91277],
  ] },
];

function sampleCorridor(corridor: [number, number][], random: () => number): [number, number] {
  const segments = corridor.slice(1).map(([x, y], index) => {
    const [lng, lat] = corridor[index];
    return { lng, lat, dx: x - lng, dy: y - lat, length: Math.hypot(x - lng, y - lat) };
  });
  let distance = random() * segments.reduce((total, segment) => total + segment.length, 0);
  const segment = segments.find(({ length }) => {
    if (distance <= length) return true;
    distance -= length;
    return false;
  }) ?? segments.at(-1)!;
  const { lng, lat, dx, dy, length } = segment;
  const offset = (random() < 0.5 ? -1 : 1) * (0.0006 + random() * 0.0026);
  return [lng + (dx * distance - dy * offset) / length, lat + (dy * distance + dx * offset) / length];
}

function irregularPlot(lng: number, lat: number, targetRai: number, random: () => number): Extract<PlotGeometry, { type: "Polygon" }> {
  const count = 5 + Math.floor(random() * 5);
  const rotation = random() * Math.PI * 2;
  const aspect = 0.65 + random() * 0.7;
  const points = Array.from({ length: count }, (_, i): [number, number] => {
    const angle = rotation + ((i + (random() - 0.5) * 0.47) / count) * Math.PI * 2;
    const radius = (0.65 + random() * 0.45) * 0.001;
    return [lng + Math.cos(angle) * radius * aspect, lat + Math.sin(angle) * radius];
  });
  points.push(points[0]);
  const scale = Math.sqrt(targetRai * 1600 / turfArea({ type: "Polygon", coordinates: [points] }));
  return { type: "Polygon", coordinates: [points.map(([x, y]) => [lng + (x - lng) * scale, lat + (y - lat) * scale])] };
}

export function bounds(geometry: PlotGeometry) {
  const positions = geometry.type === "Polygon" ? geometry.coordinates.flat() : geometry.coordinates.flat(2);
  const lng = positions.map(([x]) => x);
  const lat = positions.map(([, y]) => y);
  return {
    minLng: Math.min(...lng).toFixed(8), minLat: Math.min(...lat).toFixed(8),
    maxLng: Math.max(...lng).toFixed(8), maxLat: Math.max(...lat).toFixed(8),
  };
}

export async function seedPlots(seed: number, plan: ScenarioPlan) {
  const [geojson, offline] = await Promise.all([
    readFile(path.join(fixtureDir, "train_plots.geojson"), "utf8").then((data) => collection.parse(JSON.parse(data))),
    predictions(),
  ]);
  const training = geojson.features.map(({ geometry, properties }) => {
    const result = offline.get(properties.plot_id);
    if (!result) throw new Error("Missing Forestix training prediction");
    return {
      code: properties.plot_id, district: result.district, geometry,
      areaRai: (turfArea(geometry) / 1600).toFixed(3), result, label: properties.label_class,
    };
  });

  const random = fixedRandom(seed);
  const overlapPeer = new Map(plan.overlapPairs.map(([first, second]) => [second, first]));
  const occupied = training.map(({ geometry }) => plotBounds(geometry));
  const placements = new Map<number, ReturnType<typeof irregularPlot>>();
  function place(cell: number, corridor: [number, number][]) {
    const existing = placements.get(cell);
    if (existing) return existing;
    const targetRai = plan.small.includes(cell) ? 1.1 + random() * 1.65 : 3.1 + random() * 21.7;
    for (let attempt = 0; attempt < 1000; attempt++) {
      const [lng, lat] = sampleCorridor(corridor, random);
      const geometry = irregularPlot(lng, lat, targetRai, random);
      const { minLng, minLat, maxLng, maxLat } = plotBounds(geometry);
      // Reserve space around the parcel and its deliberately overlapping partner.
      const padding = 0.0008;
      const reserved = { minLng: minLng - padding, minLat: minLat - padding, maxLng: maxLng + padding, maxLat: maxLat + padding };
      if (occupied.some((bounds) => intersectsBounds(bounds, reserved))) continue;
      occupied.push(reserved);
      placements.set(cell, geometry);
      return geometry;
    }
    throw new Error("Unable to place synthetic plot in corridor");
  }

  const synthetic = Array.from({ length: syntheticPlotCount }, (_, i) => {
    const cell = overlapPeer.get(i) ?? i;
    const { district, corridor } = areas[cell % areas.length];
    const base = place(cell, corridor);
    const geometry: PlotGeometry = cell === i ? base : {
      type: "Polygon",
      coordinates: [base.coordinates[0].map(([lng, lat]) => [lng + 0.00011, lat - 0.00009])],
    };
    const code = "PLOT-SYN-" + seedId(i);
    const baseline = mockPrediction({ plotId: code, district, geometry, cutoffDate: cutoff });
    let result: ForestixResult = baseline;
    if (plan.red.includes(i)) result = {
      ...baseline, model_status: "RED", mod_a_class: "FOREST", mod_a_prob_forest: baseline.mod_a_conf,
      break_date: "2022-07-01", persistence_passed: true, max_yield_quota_kg: 0,
    };
    if (plan.noResult.includes(i)) result = { plot_id: code, model_status: null };
    return { code, district, geometry, areaRai: (turfArea(geometry) / 1600).toFixed(3), result, label: null };
  });
  return { training, synthetic };
}
