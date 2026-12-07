import { createHash } from "node:crypto";
import area from "@turf/area";
import { adapterModeSchema, cutoff, type ForestixAdapter, type ForestixInput, type Prediction } from "./contracts";
import { predictions } from "./fixtures";
import { triage } from "./triage";
import type { AdapterMode } from "../../shared/domain";

export function mockPrediction(input: ForestixInput): Prediction {
  const digest = createHash("sha256").update(input.plotId).digest();
  const areaRai = area(input.geometry) / 1600;
  const purePixels = Math.floor(areaRai * 10);
  const confidence = (85 + digest[0] % 15) / 100;
  const geometry = {
    area_rai: Number(areaRai.toFixed(3)),
    pure_pixels: purePixels,
    is_small_plot: areaRai < 3 || purePixels < 9,
  };
  const change = { break_date: null, persistence_passed: false };
  const status = triage({ confidence, is_forest_2020: false }, change, geometry, { cutoff_date: input.cutoffDate });
  return {
    plot_id: input.plotId,
    district: input.district ?? "Nan",
    ...geometry,
    ...change,
    mod_a_class: "NON_FOREST",
    mod_a_conf: confidence,
    mod_a_prob_forest: 1 - confidence,
    dndvi: null,
    dnbr: null,
    dvh: null,
    trigger_sensor: null,
    model_status: status,
    max_yield_quota_kg: status === "GREEN" ? Number((geometry.area_rai * 900).toFixed(3)) : null,
    evidence_svg: null,
  };
}

const mock: ForestixAdapter = {
  mode: "MOCK",
  async submit(input) { return { result: mockPrediction(input) }; },
  async health() { return { ok: true, detail: "Deterministic mock" }; },
};

const offline: ForestixAdapter = {
  mode: "OFFLINE",
  async submit(input) {
    return { result: (input.cutoffDate === cutoff && (await predictions()).get(input.plotId)) || {
      plot_id: input.plotId, model_status: null,
    } };
  },
  async health() {
    const size = (await predictions()).size;
    return { ok: size > 0, detail: `${size} Forestix training predictions` };
  },
};

const live: ForestixAdapter = {
  mode: "LIVE",
  async submit() { throw new Error("LIVE adapter is unverified"); },
  async health() { return { ok: false, detail: "Unverified — no live endpoint" }; },
};

export function configuredMode(): AdapterMode {
  return adapterModeSchema.parse(process.env.FORESTIX_MODE?.trim() || "OFFLINE");
}

export function getAdapter(mode: AdapterMode = configuredMode()): ForestixAdapter {
  return { MOCK: mock, OFFLINE: offline, LIVE: live }[mode];
}
