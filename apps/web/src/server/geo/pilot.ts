import type { PlotGeometry } from "../../shared/domain";
import { districtLabel, outsideNanDistrict } from "../../shared/monitoring";
import { intersectsBounds, overlap, plotBounds } from "./geometry";
import boundary from "./nan-boundary.json";

// Nan Province, geoBoundaries THA ADM1. Source and license are in QUICKSTART.md.
const nan = boundary as PlotGeometry;
const bounds = plotBounds(nan);

export function outsideNanPilot(geometry: PlotGeometry) {
  return !intersectsBounds(bounds, plotBounds(geometry)) || (overlap(geometry, nan)?.percentA ?? 0) < 99.99;
}

export function plotDistrictLabel(plot: { district: string; geometry: PlotGeometry }) {
  return districtLabel(plot.district, outsideNanPilot(plot.geometry));
}

export function matchesPlotDistrict(plot: Parameters<typeof plotDistrictLabel>[0], district: string) {
  const label = plotDistrictLabel(plot);
  const requested = district.toLowerCase();
  return label.toLowerCase() === requested || label !== outsideNanDistrict && plot.district.toLowerCase() === requested;
}
