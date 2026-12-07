import { cutoff } from "./contracts";
import type { modelStatuses } from "../../shared/domain";

export function triage(
  a: { confidence?: number; predicted_class?: string; is_forest_2020?: boolean },
  b: { break_date?: string | null; persistence_passed?: boolean },
  geometry: { area_rai?: number; pure_pixels?: number; is_small_plot?: boolean },
  spec: {
    cutoff_date?: string;
    plot_geometry?: { min_area_rai?: number; min_pure_pixels?: number };
    triage_thresholds?: { module_a_conf?: number; cutoff_buffer_days?: number };
  } = {},
): (typeof modelStatuses)[number] {
  const minArea = spec.plot_geometry?.min_area_rai ?? 3;
  const minPixels = spec.plot_geometry?.min_pure_pixels ?? 9;
  const minConfidence = spec.triage_thresholds?.module_a_conf ?? 0.7;
  const buffer = spec.triage_thresholds?.cutoff_buffer_days ?? 30;
  const small = geometry.is_small_plot ?? ((geometry.area_rai ?? 0) < minArea || (geometry.pure_pixels ?? 0) < minPixels);
  const forest = a.is_forest_2020 ?? (a.predicted_class === "FOREST");

  if (small || (a.confidence ?? 0) < minConfidence) return "AMBER";
  if (!forest || !b.break_date) return "GREEN";

  const days = (Date.parse(b.break_date.slice(0, 10)) - Date.parse((spec.cutoff_date ?? cutoff).slice(0, 10))) / 86_400_000;
  if (Math.abs(days) <= buffer) return "AMBER";
  return days > buffer && b.persistence_passed ? "RED" : "GREEN";
}
