import { z } from "zod";
import { adapterModes, modelStatuses, type AdapterMode, type JobState, type PlotGeometry } from "../../shared/domain";

export const cutoff = "2020-12-31";
export const offlineVersion = "a3dd914";
export const predictionSource = "fixtures/forestix/predictions.json";
export const adapterModeSchema = z.enum(adapterModes);
export const importErrorCodes = ["INVALID_CSV_ROW", "INVALID_PREDICTION", "PLOT_ID_UNMATCHED_OR_DUPLICATE"] as const;

const probability = z.number().min(0).max(1);
export const predictionSchema = z.strictObject({
  plot_id: z.string().min(1),
  district: z.string().min(1),
  area_rai: z.number().positive(),
  pure_pixels: z.number().int().nonnegative(),
  is_small_plot: z.boolean(),
  mod_a_class: z.enum(["FOREST", "NON_FOREST", "PLANTATION", "UNKNOWN"]),
  mod_a_conf: probability,
  mod_a_prob_forest: probability,
  break_date: z.iso.date().nullable(),
  dndvi: z.number().nullable(),
  dnbr: z.number().nullable(),
  dvh: z.number().nullable(),
  trigger_sensor: z.enum(["optical", "radar", "none", "both"]).nullable(),
  persistence_passed: z.boolean(),
  model_status: z.enum(modelStatuses).nullable(),
  max_yield_quota_kg: z.number().nonnegative().nullable(),
  evidence_svg: z.string().min(1).nullable(),
});

export type Prediction = z.infer<typeof predictionSchema>;
export type ForestixResult = Prediction | { plot_id: string; model_status: null };
export type ForestixInput = {
  plotId: string;
  geometry: PlotGeometry;
  cutoffDate: string;
  district?: string;
};
export interface ForestixAdapter {
  mode: AdapterMode;
  submit(input: ForestixInput): Promise<{ externalJobId?: string; result?: ForestixResult }>;
  poll?(externalJobId: string): Promise<{ state: JobState; result?: ForestixResult; error?: string }>;
  health(): Promise<{ ok: boolean; detail: string }>;
}
