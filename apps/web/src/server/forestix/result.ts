import type { mlAnalysisResults } from "../db/schema";
import { offlineVersion, predictionSource, type ForestixResult } from "./contracts";
import type { AdapterMode } from "../../shared/domain";

export function resultValues(result: ForestixResult, mode: AdapterMode) {
  const base = {
    adapterMode: mode,
    modelStatus: result.model_status,
    modelVersion: mode === "OFFLINE" ? offlineVersion : mode === "MOCK" ? "mock-rules-v2" : "unverified",
    sourceFile: mode === "OFFLINE" && "area_rai" in result ? predictionSource : null,
    raw: result,
  } satisfies Partial<typeof mlAnalysisResults.$inferInsert>;

  if (!("area_rai" in result)) return base;
  return {
    ...base,
    district: result.district,
    areaRai: String(result.area_rai),
    purePixels: result.pure_pixels,
    isSmallPlot: result.is_small_plot,
    modAClass: result.mod_a_class,
    modAConf: result.mod_a_conf,
    modAProbForest: result.mod_a_prob_forest,
    breakDate: result.break_date,
    dndvi: result.dndvi,
    dnbr: result.dnbr,
    dvh: result.dvh,
    triggerSensor: result.trigger_sensor,
    persistencePassed: result.persistence_passed,
    maxYieldQuotaKg: result.max_yield_quota_kg === null ? null : String(result.max_yield_quota_kg),
  };
}
