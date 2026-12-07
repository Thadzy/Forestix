import { describe, expect, it } from "vitest";
import { getAdapter } from "@/server/forestix/adapters";
import { cutoff } from "@/server/forestix/contracts";
import { predictions } from "@/server/forestix/fixtures";
import { triage } from "@/server/forestix/triage";

const big = { area_rai: 5, pure_pixels: 36, is_small_plot: false };
const small = { area_rai: 1.8, pure_pixels: 6, is_small_plot: true };
const forest = { predicted_class: "FOREST", confidence: 0.9, is_forest_2020: true };
const nonForest = { predicted_class: "NON_FOREST", confidence: 0.9, is_forest_2020: false };
const post = { break_date: "2023-03-15", persistence_passed: true };
const none = { break_date: null, persistence_passed: false };

describe("Forestix SA-4 triage", () => {
  it.each([
    ["old farm", nonForest, none, big, "GREEN"],
    ["persistent clearing", { ...forest, confidence: 0.88 }, post, big, "RED"],
    ["low confidence", { ...forest, confidence: 0.62 }, post, big, "AMBER"],
    ["small plot", { ...forest, confidence: 0.95 }, post, small, "AMBER"],
    ["break in buffer", { ...forest, confidence: 0.92 }, { ...post, break_date: "2021-01-15" }, big, "AMBER"],
    ["old farm geometry guard", { ...nonForest, confidence: 0.92 }, none, small, "AMBER"],
    ["temporary change", forest, { break_date: "2022-03-15", persistence_passed: false }, big, "GREEN"],
    ["near-cutoff non-forest", nonForest, { ...post, break_date: "2021-01-15" }, big, "GREEN"],
    ["buffer includes day 30", forest, { ...post, break_date: "2021-01-30" }, big, "AMBER"],
    ["persistent break on day 31", forest, { ...post, break_date: "2021-01-31" }, big, "RED"],
  ] as const)("%s", (_name, a, b, geometry, expected) => {
    expect(triage(a, b, geometry)).toBe(expected);
  });
});

const input = {
  plotId: "G2-MC-002", cutoffDate: cutoff,
  geometry: { type: "Polygon" as const, coordinates: [[[100, 19], [100.001, 19], [100.001, 19.001], [100, 19.001], [100, 19]]] },
};

describe("adapters", () => {
  it("parses all 93 Forestix predictions and retains exact class counts", async () => {
    const results = await predictions();
    expect(results.size).toBe(93);
    const histogram = { GREEN: 0, AMBER: 0, RED: 0 };
    for (const row of results.values()) {
      expect(row).not.toHaveProperty("label_class");
      expect(row.model_status).not.toBeNull();
      if (row.model_status) histogram[row.model_status]++;
    }
    expect(histogram).toEqual({ GREEN: 39, AMBER: 38, RED: 16 });
  });

  it("returns OFFLINE output only for the training cutoff and matching ID", async () => {
    const adapter = getAdapter("OFFLINE");
    expect(await adapter.submit(input)).toMatchObject({ result: { model_status: "AMBER" } });
    expect(await adapter.submit({ ...input, cutoffDate: "2021-12-31" })).toEqual({ result: { plot_id: input.plotId, model_status: null } });
    expect(await adapter.submit({ ...input, plotId: "missing" })).toEqual({ result: { plot_id: "missing", model_status: null } });
  });

  it("returns stable mocked results without fabricated evidence", async () => {
    const adapter = getAdapter("MOCK");
    const first = await adapter.submit(input);
    expect(first).toEqual(await adapter.submit(input));
    expect(first.result).toMatchObject({ model_status: "GREEN", evidence_svg: null, dndvi: null, dnbr: null, dvh: null });
    const small = await adapter.submit({
      ...input,
      geometry: { type: "Polygon", coordinates: [[[100, 19], [100.0003, 19], [100.0003, 19.0003], [100, 19.0003], [100, 19]]] },
    });
    expect(small.result).toMatchObject({ model_status: "AMBER", is_small_plot: true, break_date: null });
    expect((await getAdapter("LIVE").health()).ok).toBe(false);
  });
});
