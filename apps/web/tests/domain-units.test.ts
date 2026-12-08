import { describe, expect, it } from "vitest";
import type { PlotGeometry } from "@/shared/domain";
import { syntheticContactPhone } from "@/shared/monitoring";
import { readJson } from "@/server/api/domain";
import { areaRai, overlap, plotGeometry } from "@/server/geo/geometry";
import { massBalance } from "@/server/ledger/balance";
import { riskLevel } from "@/server/risk/engine";
import { compareTransactionCodes, transactionCode } from "@/server/transactions/codes";
import { createSchema, documentHash } from "@/server/transactions/contracts";
import { parseTransactionCsv } from "@/server/transactions/import";
import { compareCases } from "@/server/validation/service";

export function rectangle(x: number, y: number, width = .001): PlotGeometry {
  return { type: "Polygon", coordinates: [[[x, y], [x + width, y], [x + width, y + width], [x, y + width], [x, y]]] };
}

it("renders synthetic contact numbers and hides legacy or user contacts", () => {
  expect(syntheticContactPhone({ phone: "081-234-5678", provenance: "SYNTHETIC" })).toBe("081-234-5678");
  expect(syntheticContactPhone({ phone: "SYN-PHONE-1", provenance: "SYNTHETIC" })).toBeNull();
  expect(syntheticContactPhone({ phone: "081-234-5678", provenance: "USER" })).toBeNull();
});

it("sorts transaction sequences numerically across digit widths and accepts legacy codes", () => {
  expect(["TXN-SYN-0001", transactionCode(10_000), transactionCode(9_999)].sort(compareTransactionCodes))
    .toEqual(["TXN-9999", "TXN-10000", "TXN-SYN-0001"]);
});

describe("geospatial rules", () => {
  it("computes Rai, actual polygon intersections, and duplicate geometries independent of ring order", () => {
    const a = rectangle(100, 18);
    const b = rectangle(100.0005, 18);
    expect(areaRai(a)).toBeGreaterThan(7);
    expect(overlap(a, b)).toMatchObject({ duplicate: false });
    expect(overlap(a, b)?.percentA).toBeCloseTo(50, 4);
    expect(overlap(a, rectangle(100.001, 18))).toBeNull();
    if (a.type !== "Polygon") throw new Error("fixture");
    expect(overlap(a, { ...a, coordinates: [[...a.coordinates[0]].reverse()] })?.duplicate).toBe(true);
  });

  it("rejects invalid rings, self-intersections, out-of-bounds coordinates and excess vertices", () => {
    expect(plotGeometry.safeParse(rectangle(96, 18)).success).toBe(false);
    expect(plotGeometry.safeParse({ type: "Polygon", coordinates: [[[100, 18], [101, 19], [100, 19], [101, 18], [100, 18]]] }).success).toBe(false);
    expect(plotGeometry.safeParse({ type: "Polygon", coordinates: [[[100, 18], [101, 19], [100, 19], [101, 18]]] }).success).toBe(false);
    expect(plotGeometry.safeParse({ type: "Polygon", coordinates: [Array.from({ length: 5001 }, () => [100, 18])] }).success).toBe(false);
  });

  it("accepts polygon holes and multipolygons and ignores land in holes", () => {
    const a = rectangle(100, 18, .01);
    const hole = rectangle(100.002, 18.002, .003);
    if (a.type !== "Polygon" || hole.type !== "Polygon") throw new Error("fixture");
    const geometry = { ...a, coordinates: [...a.coordinates, ...hole.coordinates] };
    expect(plotGeometry.safeParse({ type: "MultiPolygon", coordinates: [geometry.coordinates] }).success).toBe(true);
    expect(overlap(geometry, hole)).toBeNull();
  });
});

describe("ledger and risk rules", () => {
  it("uses tolerance on the available balance and keeps chronological variance after later receipts", () => {
    const make = (i: number, movement: Parameters<typeof massBalance>[0][number]["movement"], quantityKg: string) => ({
      id: String(i), movement, quantityKg, createdAt: new Date(i), occurredAt: new Date(i),
      reason: null, approverId: null, transactionId: null,
    });
    expect(massBalance([make(0, "OPENING", "100"), make(1, "OUT", "100.500")], .005).status).toBe("BALANCED");
    const out = massBalance([
      make(4, "IN", "10"), { ...make(3, "ADJUSTMENT", "100"), reason: "unapproved" },
      { ...make(1, "LOSS", "1"), reason: "moisture" }, make(0, "OPENING", "100"), make(2, "OUT", "100"),
      { ...make(5, "ADJUSTMENT", "2"), reason: "approved", approverId: "review" },
    ], .005);
    expect(out).toMatchObject({ status: "VIOLATION", varianceKg: 1, lossesKg: 1, adjustmentsKg: 2, availableKg: 11 });
    expect(out.timeline.map(({ id }) => id)).toEqual(["0", "1", "2", "3", "4", "5"]);
  });

  it("honors risk thresholds and missing data unless another rule makes the score HIGH", () => {
    const thresholds = { high: 60, medium: 25 };
    expect([riskLevel(24, false, thresholds), riskLevel(25, false, thresholds), riskLevel(59, true, thresholds),
      riskLevel(60, true, thresholds)].map(({ level }) => level)).toEqual(["LOW", "MEDIUM", "INSUFFICIENT_DATA", "HIGH"]);
  });

  it("calculates metrics using sets and micro-averages, leaving undefined denominators null", () => {
    const type = "DUPLICATE_TRANSACTION";
    const result = compareCases([{ type, key: "a" }, { type, key: "a" }, { type, key: "b" }],
      [{ type, key: "a" }, { type: "YIELD_MISMATCH", key: "c" }]);
    expect(result.overall).toEqual({ tp: 1, fp: 1, fn: 1, precision: .5, recall: .5, pass: false });
    expect(result.types.find(({ type }) => type === "POLYGON_OVERLAP")?.precision).toBeNull();
  });
});

describe("transaction and API inputs", () => {
  it("normalizes Unicode/case/whitespace on document numbers and timestamps in fallback fingerprints", () => {
    const uuid = "2e9fae37-efcf-4f76-87fb-df14f05c646b";
    const row = createSchema.parse({ type: "PURCHASE", supplierId: uuid, seasonId: uuid, weightKg: 12.345, occurredAt: "2025-05-02T12:00:00+07:00" });
    expect(documentHash(row)).toBe(documentHash({ ...row, occurredAt: "2025-05-02T05:00:00Z" }));
    expect(documentHash({ ...row, documentNumber: " ａB  01 " })).toBe(documentHash({ ...row, documentNumber: "AB 01" }));
    expect(createSchema.safeParse({ ...row, weightKg: 12.3456 }).success).toBe(false);
  });

  it("parses quoted CSV fields, flags malformed rows, and rejects missing or duplicate headers", () => {
    const header = "type,seasonId,supplierId,occurredAt,weightKg,externalRef";
    const input = header + '\r\nPURCHASE,s,t,d,12.3,"ext, ref"\r\nPURCHASE,only\r\n';
    expect(parseTransactionCsv(input)).toEqual([
      { line: 2, fields: { type: "PURCHASE", seasonId: "s", supplierId: "t", occurredAt: "d", weightKg: 12.3, externalRef: "ext, ref" } },
      { line: 3, error: expect.any(String) },
    ]);
    expect(() => parseTransactionCsv(header + ",type\nrow")).toThrow();
    expect(() => parseTransactionCsv("type,weightKg\nPURCHASE,10")).toThrow();
  });

  it("rejects oversized declared and streamed requests, and requires JSON", async () => {
    const url = "http://localhost/api/plots/import";
    const json = { "content-type": "application/json" };
    await expect(readJson(new Request(url, { method: "POST", body: "{}", headers: { ...json, "content-length": "4000001" } })))
      .rejects.toMatchObject({ status: 413 });
    await expect(readJson(new Request(url, { method: "POST", body: "a".repeat(4_000_001), headers: json }))).rejects.toMatchObject({ status: 413 });
    await expect(readJson(new Request(url, { method: "POST", body: "{}", headers: json }))).resolves.toEqual({});
    await expect(readJson(new Request(url, { method: "POST", body: "{}", headers: { "content-type": "text/plain" } })))
      .rejects.toMatchObject({ status: 415 });
  });
});
