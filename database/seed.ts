import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { hash } from "bcryptjs";
import { and, count, eq, like, notExists, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import { anomalyTypes, demoAccounts, demoEmail, roleCodes } from "../apps/web/src/shared/domain";
import { refreshDetection } from "../apps/web/src/server/anomaly/service";
import { syncPlotEligibility } from "../apps/web/src/server/land-documents/eligibility";
import { audit, lockOrganization, type Mutation } from "../apps/web/src/server/domain/context";
import { riskDefaults } from "../apps/web/src/server/domain/policy";
import { writeAudit } from "../apps/web/src/server/audit/write";
import { createDatabase, repoRoot, transact, type Database, type Transaction } from "../apps/web/src/server/db/client";
import * as s from "../apps/web/src/server/db/schema";
import { sanitizeEvidence } from "../apps/web/src/server/evidence/sanitize";
import { cutoff } from "../apps/web/src/server/forestix/contracts";
import { fixtureDir } from "../apps/web/src/server/forestix/fixtures";
import { resultValues } from "../apps/web/src/server/forestix/result";
import { plotCodeAllocator } from "../apps/web/src/server/plots/codes";
import { resetLocalDatabase } from "./reset";
import { bounds, seedId, seedPlots } from "./seed-geometry";
import { demoSeed, farmerCount, fixedRandom, intakesPerSeason, purchasesPerSeason, scenarioPlan, shuffle,
  trainingPlotCount, type ScenarioPlan } from "./seed-scenarios";

export function seedUuid(key: string) {
  const h = createHash("sha256").update("woodsense-demo:" + key).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const at = new Date("2025-10-31T17:00:00.000Z");
const organizationId = seedUuid("organization");
const admin = seedUuid("user:ADMIN");
const reviewer = seedUuid("user:officer1");
const seedVersion = 6;
const engineContext: Mutation = {
  actor: { id: admin, name: "ADMIN", organizationId, roles: ["ADMIN"], supplierId: null, sessionId: admin },
  provenance: "SYNTHETIC",
};
const seedEvent = seedUuid("audit:seed-v2");
const base = { organizationId, createdAt: at, updatedAt: at, createdBy: admin, provenance: "SYNTHETIC" } as const;
const record = (key: string) => ({ ...base, id: seedUuid(key) });
const quantity = (value: number) => value.toFixed(3);
export const seedPasswordSchema = z.string().min(10).refine((value) => Buffer.byteLength(value) <= 72);

const seasons = [
  { code: "2024-main", name: "2024/25 รอบหลัก", startsOn: "2024-05-01", endsOn: "2024-10-31" },
  { code: "2025-off", name: "2025 รอบนอกฤดู", startsOn: "2024-11-01", endsOn: "2025-04-30" },
  { code: "2025-main", name: "2025/26 รอบหลัก", startsOn: "2025-05-01", endsOn: "2025-10-31" },
].map((season) => ({ ...record("season:" + season.code), ...season }));

const network = Array.from({ length: 4 }, (_, i) => ({
  ...record("network:" + i), code: "NET-" + seedId(i), name: `ศูนย์รวบรวมจำลอง ${i + 1}`,
  type: i % 2 ? "SILO" as const : "AGGREGATOR" as const,
}));
const collectors = Array.from({ length: 12 }, (_, i) => ({
  ...record("collector:" + i), code: "COL-" + seedId(i), name: `จุดรับซื้อจำลอง ${i + 1}`,
  type: "COLLECTOR" as const, parentSupplierId: network[i % network.length].id,
}));
const factory = { ...record("factory"), code: "FAC-0001", name: "โรงงานสาธิตน่าน", type: "FACTORY" as const };
const transporter = { ...record("transporter"), code: "TRP-0001", name: "ผู้ขนส่งสาธิตน่าน", type: "TRANSPORTER" as const };
const vehicles = Array.from({ length: 15 }, (_, i) => ({
  ...record("vehicle:" + i), code: "VEH-" + seedId(i), registration: "รถจำลอง " + seedId(i), supplierId: transporter.id,
}));
const given = ["ใจดี", "ขวัญข้าว", "กล้าดิน", "ใบข้าว", "แก้วนา", "สายหมอก", "สายฝน", "ช่อข้าว", "พอใจ", "นที"];
const family = ["บ้านดอย", "ปลายนา", "ต้นน้ำ", "ริมป่า", "ผืนนา", "ลำน้ำ", "สันเขา", "เนินดิน", "กล้าหญ้า", "สายลม", "ทุ่งกว้าง", "วิวดอย"];
function seedFarmers(plan: ScenarioPlan, seed: number) {
  const phoneGroup = new Map(plan.sharedPhones.flatMap((members, i) => members.map((farmer) => [farmer, i] as const)));
  // Use a separate RNG stream and disjoint suffixes so only the planned groups share numbers.
  const random = fixedRandom(seed + 2);
  const numbers = Array.from({ length: plan.sharedPhones.length + farmerCount }, (_, i) => {
    const prefix = "08" + Math.floor(random() * 10);
    const middle = String(Math.floor(random() * 1000)).padStart(3, "0");
    return `${prefix}-${middle}-${String(i).padStart(4, "0")}`;
  });
  return Array.from({ length: farmerCount }, (_, i) => ({
    ...record("farmer:" + i), code: "F-SYN-" + seedId(i),
    name: `${given[i % given.length]} ${family[Math.floor(i / given.length)]}`,
    supplierId: collectors[i % collectors.length].id,
    phone: numbers[phoneGroup.get(i) ?? (plan.sharedPhones.length + i)],
  }));
}

const policy = {
  ...record("policy"), key: "procurement", version: 1, reason: "นโยบายตั้งต้นของข้อมูลสาธิต",
  effectiveAt: new Date("2024-05-01T00:00:00Z"),
  value: { cutoff_date: cutoff, yield_cap_kg_per_rai: 900, block_over_quota: false, mass_balance_tolerance: 0.005, two_person_approval: true },
};
const riskRules = {
  ...record("risk-rules:d019"), key: "risk_rules", version: 2, reason: "กฎความเสี่ยงตาม D-019",
  effectiveAt: policy.effectiveAt,
  value: riskDefaults,
};

const digest = (fields: unknown[]) => createHash("sha256").update(JSON.stringify(fields)).digest("hex");

type PlotRow = typeof s.plots.$inferInsert & { id: string; farmerId: string; areaRai: string };

function flows(plots: PlotRow[], plan: ScenarioPlan, seed: number, modelRed: Set<number>) {
  const random = fixedRandom(seed + 1);
  const collectorLots = seasons.flatMap((season, si) => collectors.map((collector, i) => ({
    ...record(`collector-lot:${si}:${i}`), code: `LOT-C-${si + 1}-${seedId(i)}`, holderId: collector.id, seasonId: season.id,
  })));
  const networkLots = seasons.flatMap((season, si) => network.map((hub, i) => ({
    ...record(`network-lot:${si}:${i}`), code: `LOT-N-${si + 1}-${seedId(i)}`, holderId: hub.id, seasonId: season.id,
  })));
  const factoryLots = seasons.flatMap((season, si) => Array.from({ length: intakesPerSeason }, (_, i) => ({
    ...record(`factory-lot:${si}:${i}`), code: `LOT-F-${si + 1}-${seedId(i)}`, holderId: factory.id, seasonId: season.id,
  })));
  const lots = [...collectorLots, ...networkLots, ...factoryLots];
  const transactions: (typeof s.transactions.$inferInsert & { id: string })[] = [];
  const movements: (typeof s.stockLedger.$inferInsert)[] = lots.map((lot) => ({
    ...record("opening:" + lot.id), holderId: lot.holderId, lotId: lot.id,
    seasonId: lot.seasonId, movement: "OPENING", quantityKg: "0", occurredAt: new Date(seasons.find((season) => season.id === lot.seasonId)!.startsOn),
  }));
  const edges: (typeof s.lotTransfers.$inferInsert)[] = [];
  const intakes: (typeof s.factoryIntakes.$inferInsert)[] = [];
  const consumed = new Map<string, number>();
  const stock = new Map<string, number>();
  const transactionLabels: (typeof s.groundTruthLabels.$inferInsert)[] = [];
  const addLabel = (type: (typeof anomalyTypes)[number], subject: { plotId?: string; transactionId: string; seasonId: string }, expected: object) => {
    const key = type + ":" + subject.transactionId;
    transactionLabels.push({ ...record("label:" + key), code: key, type, ...subject, expected });
  };

  function txn(type: "PURCHASE" | "TRANSFER" | "INTAKE", si: number, supplierId: string, lotId: string,
    weightKg: number, options: Partial<typeof s.transactions.$inferInsert> = {}) {
    const code = "TXN-SYN-" + seedId(transactions.length);
    const day = type === "PURCHASE" ? 1 + Math.floor((transactions.length % 280) / 4)
      : type === "TRANSFER" ? 75 + Math.floor((transactions.length - 840) / 3) : 120 + (transactions.length - 940) % 20;
    const time = new Date(Date.parse(seasons[si].startsOn) + day * 86_400_000);
    const row = {
      ...record(code), code, type, seasonId: seasons[si].id, supplierId, lotId, occurredAt: time,
      weightKg: quantity(weightKg), moisturePct: "14.00", externalRef: "DOC-" + code,
      documentHash: digest([type, code, supplierId, quantity(weightKg), time.toISOString()]), ...options,
    };
    transactions.push(row);
    return row;
  }

  function move(lot: (typeof lots)[number], transaction: ReturnType<typeof txn>, movement: "IN" | "OUT", amount: number) {
    movements.push({
      ...record(`${transaction.code}:${movement}`), holderId: lot.holderId, lotId: lot.id, seasonId: lot.seasonId,
      transactionId: transaction.id, movement, quantityKg: quantity(amount), occurredAt: transaction.occurredAt,
    });
    stock.set(lot.id, (stock.get(lot.id) ?? 0) + (movement === "IN" ? amount : -amount));
  }

  const plotIndices = plots.map((_, i) => i);
  const eligible = plotIndices.filter((i) => plots[i].procurementEligibility === "ELIGIBLE");
  const provisional = plotIndices.filter((i) => !modelRed.has(i) && plots[i].procurementEligibility === "PENDING_REVIEW");
  const collectorFor = (index: number) => index % farmerCount % collectors.length;
  for (const [si, season] of seasons.entries()) {
    const injection = plan.flows[si];
    const duplicates = new Set(injection.duplicates);
    const eligiblePool = shuffle(eligible, random);
    const provisionalPool = shuffle(provisional, random);
    const syntheticEligible = eligiblePool.filter((i) => i >= trainingPlotCount);
    const mismatchPlots = new Map(injection.yieldMismatch.map((slot, i) => [slot, syntheticEligible[i]]));
    const ineligiblePlots = new Map(injection.ineligibleSales.map(({ index, plotIndex }) => [index, plotIndex]));
    const coverage = collectors.map((_, i) => eligiblePool.find((index) => collectorFor(index) === i)
      ?? provisionalPool.find((index) => collectorFor(index) === i)!);
    const eligiblePositions = new Set([...injection.yieldMismatch, ...injection.duplicates.flatMap((i) => [i - 1, i])]);
    const available = shuffle(Array.from({ length: purchasesPerSeason - collectors.length }, (_, i) => i + collectors.length)
      .filter((i) => !eligiblePositions.has(i) && !ineligiblePlots.has(i)), random);
    const extra = purchasesPerSeason * 0.8 - eligiblePositions.size - coverage.filter((i) => eligible.includes(i)).length;
    for (const i of available.slice(0, extra)) eligiblePositions.add(i);
    let eligibleCursor = 0;
    let provisionalCursor = 0;
    let previousPlotIndex = 0;
    for (let slot = 0; slot < purchasesPerSeason; slot++) {
      const duplicate = duplicates.has(slot);
      const mismatchIndex = mismatchPlots.get(slot);
      const duplicateSource = duplicates.has(slot + 1) ? syntheticEligible[slot % syntheticEligible.length] : undefined;
      const plotIndex = duplicate ? previousPlotIndex : coverage[slot] ?? ineligiblePlots.get(slot) ?? mismatchIndex
        ?? duplicateSource
        ?? (eligiblePositions.has(slot) ? eligiblePool[eligibleCursor++ % eligiblePool.length] : provisionalPool[provisionalCursor++ % provisionalPool.length]);
      previousPlotIndex = plotIndex;
      const plot = plots[plotIndex];
      const collectorIndex = collectorFor(plotIndex);
      const collectorLot = collectorLots[si * collectors.length + collectorIndex];
      const previous = transactions.at(-1);
      const weightKg = duplicate ? Number(previous!.weightKg) : Number(quantity(mismatchIndex !== undefined
        ? Number(plot.areaRai) * 1100 : Math.min(200 + Math.floor(random() * 500), Number(plot.areaRai) * 55)));
      const purchase = txn("PURCHASE", si, collectorLot.holderId, collectorLot.id, weightKg, {
        sourcePlotId: plot.id,
        vehicleId: duplicate ? previous!.vehicleId : vehicles[slot % vehicles.length].id,
        ...(duplicate ? { documentHash: previous!.documentHash, occurredAt: previous!.occurredAt } : {}),
      });
      move(collectorLot, purchase, "IN", weightKg);
      const key = plot.id + ":" + season.id;
      consumed.set(key, (consumed.get(key) ?? 0) + weightKg);
      const subject = { transactionId: purchase.id, plotId: plot.id, seasonId: season.id };
      if (duplicate) addLabel("DUPLICATE_TRANSACTION", subject, { signal: "SAME_DOCUMENT_HASH", peerTransactionId: previous!.id });
      if (mismatchIndex !== undefined) addLabel("YIELD_MISMATCH", subject, { signal: "WEIGHT_OVER_CAP" });
      if (ineligiblePlots.has(slot)) addLabel("SALES_ON_INELIGIBLE_PLOT", subject, {
        signal: modelRed.has(plotIndex) ? "MODEL_RED" : plot.procurementEligibility,
      });
    }
  }

  // Retain one collector's stock each season outside the four downstream overdraw scenarios.
  const routedLots = collectorLots.flatMap((source, index) => {
    const collectorIndex = index % collectors.length;
    if (collectorIndex === collectors.length - 1) return [];
    const si = Math.floor(index / collectors.length);
    return [{ source, si, target: networkLots[si * network.length + collectorIndex % network.length] }];
  });
  for (let i = 0; i < 100; i++) {
    const { source, si, target } = routedLots[i % routedLots.length];
    const weight = Math.max(1, Math.floor((stock.get(source.id) ?? 0) * 0.16));
    const transfer = txn("TRANSFER", si, source.holderId, source.id, weight, { counterpartyId: target.holderId });
    move(source, transfer, "OUT", weight);
    move(target, transfer, "IN", weight);
    edges.push({
      ...record("merge:" + transfer.id), parentLotId: source.id, childLotId: target.id, quantityKg: quantity(weight), kind: "MERGE",
    });
  }

  for (let i = 0; i < factoryLots.length; i++) {
    const si = Math.floor(i / intakesPerSeason);
    const slot = i % intakesPerSeason;
    const injection = plan.flows[si];
    const overdrawIndex = injection.overdraw.indexOf(slot);
    const source = networkLots[si * network.length + (overdrawIndex >= 0 ? overdrawIndex : i % network.length)];
    const target = factoryLots[i];
    const missingTrace = injection.missingTrace.includes(slot);
    const overdraw = overdrawIndex >= 0;
    const available = stock.get(source.id) ?? 0;
    // Missing-trace receipts have no source stock to derive their weight from.
    const weight = missingTrace ? 500 + ((seed + i * 173) % 2000)
      : overdraw ? Math.max(500, Math.ceil(available) + 500)
        : Math.min(Math.floor(available), Math.max(500, Math.floor(available * 0.12)));
    if (weight < 500) throw new Error("Seed could not allocate a realistic intake without overdrawing stock");
    const intake = txn("INTAKE", si, target.holderId, target.id, weight, {
      counterpartyId: missingTrace ? null : source.holderId, vehicleId: vehicles[i % vehicles.length].id,
    });
    if (!missingTrace) {
      move(source, intake, "OUT", weight);
      edges.push({
        ...record("split:" + intake.id), parentLotId: source.id, childLotId: target.id, quantityKg: quantity(weight), kind: "SPLIT",
      });
    }
    move(target, intake, "IN", weight);
    intakes.push({ ...record("intake:" + intake.id), transactionId: intake.id, factoryId: factory.id, lotId: target.id, weightKg: quantity(weight) });
    if (missingTrace || overdraw) {
      addLabel(missingTrace ? "MISSING_TRACEABILITY" : "MASS_BALANCE_VIOLATION", { transactionId: intake.id, seasonId: target.seasonId }, {
        signal: missingTrace ? "MISSING_PARENT_LOT" : "OUT_ABOVE_AVAILABLE", lotId: missingTrace ? target.id : source.id,
      });
    }
  }
  return { lots, transactions, movements, edges, intakes, consumed, transactionLabels };
}

async function seedFarmerAccount(tx: Transaction, passwordHash: string) {
  const { role, account, name } = demoAccounts.find(({ role }) => role === "FARMER")!;
  const farmerId = seedUuid("farmer:0"); // Owns plots at indices 0 and 120 in both datasets.
  const user = record("user:" + account);
  const [existing] = await tx.select({ id: s.users.id }).from(s.users)
    .where(and(eq(s.users.id, user.id), eq(s.users.organizationId, organizationId)));
  if (existing) return;
  await tx.insert(s.users).values({ ...user, farmerId, email: demoEmail(account), name, passwordHash, createdBy: null });
  await tx.insert(s.roles).values({ code: role, provenance: "SYNTHETIC" }).onConflictDoNothing();
  await tx.insert(s.userRoles).values({ ...record("assignment:" + user.id), userId: user.id, role });
  await audit(tx, engineContext, "CREATE_DEMO_FARMER_ACCOUNT", "users", user.id, { role, farmerId });
}

// Minimal valid PDF used as the demo land title file.
const demoTitlePdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\n"
  + "trailer<</Root 1 0 R>>\n%%EOF\n");
const pendingTitleDemoPlots = 2;

/** Gives every reviewed-eligible plot a verified demo title, except a few left pending to demonstrate the flow. */
async function seedLandDocuments(tx: Transaction) {
  const org = eq(s.plots.organizationId, organizationId);
  const rows = await tx.select({
    id: s.plots.id, code: s.plots.code, provenance: s.plots.provenance,
    sales: tx.$count(s.transactions, and(eq(s.transactions.sourcePlotId, s.plots.id), eq(s.transactions.organizationId, s.plots.organizationId))),
  }).from(s.plots).where(and(org, eq(s.plots.reviewEligibility, "ELIGIBLE"),
    notExists(tx.select({ id: s.landDocuments.id }).from(s.landDocuments).where(and(
      eq(s.landDocuments.plotId, s.plots.id), eq(s.landDocuments.organizationId, s.plots.organizationId))))))
    .orderBy(s.plots.code);
  if (!rows.length) return;
  const pending = new Set([...rows].sort((a, b) => a.sales - b.sales || a.code.localeCompare(b.code))
    .slice(0, pendingTitleDemoPlots).map(({ id }) => id));
  const reviewedAt = new Date(at);
  await tx.insert(s.landDocuments).values(rows.map((plot, i) => ({
    ...base, id: seedUuid("land-title:" + plot.id), provenance: plot.provenance, createdBy: reviewer, plotId: plot.id,
    docType: "CHANOTE" as const, docNumber: "DEMO-" + String(10001 + i), bytes: demoTitlePdf, byteSize: demoTitlePdf.length,
    contentType: "application/pdf", filename: "demo-title-" + plot.code + ".pdf",
    ...(pending.has(plot.id) ? { status: "PENDING" as const }
      : { status: "VERIFIED" as const, reviewedBy: admin, reviewedAt }),
  })));
  for (const id of pending) await syncPlotEligibility(tx, engineContext, id, { seed: "pending land title demo" });
  await audit(tx, engineContext, "SEED_LAND_DOCUMENTS", "organizations", organizationId,
    { verified: rows.length - pending.size, pending: pending.size });
}

export async function seedDatabase(db: Database, input: string, seed = demoSeed) {
  const password = seedPasswordSchema.parse(input);
  async function existingSeed(reader: Database | Transaction) {
    const [org] = await reader.select({ id: s.organizations.id }).from(s.organizations)
      .where(eq(s.organizations.id, organizationId));
    if (!org) return null;
    const [marker] = await reader.select({ version: s.systemSettings.version, value: s.systemSettings.value })
      .from(s.systemSettings).where(and(eq(s.systemSettings.organizationId, org.id), eq(s.systemSettings.key, "demo_seed")))
      .orderBy(sql`${s.systemSettings.version} desc`).limit(1);
    if (!marker || ![3, 4, 5, seedVersion].includes(marker.version) || (marker.value as { seed?: number } | null)?.seed !== seed) {
      throw new Error("Existing demo data uses a different seed version or RNG seed. Stop the dev server and run npm run db:seed -- --reset for local PGlite, or use a fresh database.");
    }
    return marker.version;
  }
  const plan = scenarioPlan(seed);
  const farmers = seedFarmers(plan, seed);
  const previous = await existingSeed(db);
  if (previous !== null) {
    if (previous < seedVersion) await transact(db, async (tx) => {
      await lockOrganization(tx, engineContext.actor);
      const current = await existingSeed(tx);
      if (current === seedVersion) return;
      if (current === 3) {
        for (const { id, phone } of farmers) {
          await tx.update(s.farmers).set({ phone, updatedAt: new Date() }).where(and(
            eq(s.farmers.organizationId, organizationId), eq(s.farmers.id, id),
            eq(s.farmers.provenance, "SYNTHETIC"), like(s.farmers.phone, "SYN-PHONE-%"),
          ));
        }
        await audit(tx, engineContext, "UPDATE_SEED_CONTACTS", "organizations", organizationId, { version: 4 }, { version: 3 });
      }
      await seedFarmerAccount(tx, await hash(password, 12));
      await seedLandDocuments(tx);
      await tx.update(s.systemSettings).set({ version: seedVersion, updatedAt: new Date() }).where(and(
        eq(s.systemSettings.organizationId, organizationId), eq(s.systemSettings.key, "demo_seed"), eq(s.systemSettings.version, previous),
      ));
    });
    return seedCounts(db);
  }
  const [data, passwordHash] = await Promise.all([seedPlots(seed, plan), hash(password, 12)]);
  const people = demoAccounts.filter(({ role }) => role !== "FARMER").map(({ role, account, name }) => ({
    ...record("user:" + (role === "ADMIN" ? role : account)), role, email: demoEmail(account), name,
    passwordHash, createdBy: null,
  }));
  const inputPlots = [...data.training, ...data.synthetic];
  const allocate = plotCodeAllocator([]);
  const codes = new Map([...inputPlots].sort((a, b) => seedUuid("plot:" + a.code).localeCompare(seedUuid("plot:" + b.code)))
    .map(({ code, district }) => {
      const publicCode = allocate(district);
      if (!publicCode) throw new Error("Too many plots in seed district");
      return [code, publicCode];
    }));
  const green = shuffle(inputPlots.filter(({ result }) => result.model_status === "GREEN"), fixedRandom(seed + 2));
  const provisionalOverrides = new Map([
    ...plan.notEligible.map((i) => [data.synthetic[i].code, "NOT_ELIGIBLE"] as const),
    ...plan.suspended.map((i) => [data.synthetic[i].code, "SUSPENDED"] as const),
  ]);
  const verified = new Set(green.filter(({ code }) => !provisionalOverrides.has(code))
    .slice(0, Math.round(green.length * 0.6)).map(({ code }) => code));
  const plots: PlotRow[] = inputPlots.map((item, i) => ({
    ...record("plot:" + item.code), code: codes.get(item.code)!, forestixRef: item.label ? item.code : null, district: item.district, geometry: item.geometry,
    ...bounds(item.geometry), areaRai: item.areaRai, farmerId: farmers[i % farmers.length].id,
    finalVerifiedStatus: verified.has(item.code) ? "VERIFIED_OK" : provisionalOverrides.has(item.code) ? "NOT_ELIGIBLE" : "PENDING",
    procurementEligibility: verified.has(item.code) ? "ELIGIBLE" : provisionalOverrides.get(item.code) ?? "PENDING_REVIEW",
    reviewEligibility: verified.has(item.code) ? "ELIGIBLE" : provisionalOverrides.get(item.code) ?? "PENDING_REVIEW",
    provenance: item.label ? "FORESTIX_TRAIN" : "SYNTHETIC",
  }));
  const evidence = await Promise.all(data.training.map(async ({ code, result }) => {
    if (!result.evidence_svg) throw new Error("Missing training evidence");
    const filename = path.basename(result.evidence_svg);
    const file = await readFile(path.join(fixtureDir, "evidence", filename), "utf8");
    return {
      ...record("evidence:" + code), provenance: "FORESTIX_TRAIN" as const, plotId: seedUuid("plot:" + code),
      filename, sourceFile: "fixtures/forestix/evidence/" + filename, svg: sanitizeEvidence(file),
    };
  }));
  const evidenceByPlot = new Map(evidence.map((row) => [row.plotId, row.id]));
  const modelRed = new Set([
    ...data.training.flatMap(({ result }, i) => result.model_status === "RED" ? [i] : []),
    ...plan.red.map((i) => trainingPlotCount + i),
  ]);
  const { lots, transactions, movements, edges, intakes, consumed, transactionLabels } = flows(plots, plan, seed, modelRed);
  const plannedPlot = (i: number) => plots[trainingPlotCount + i].id;
  const plotLabel = (type: (typeof s.groundTruthLabels.$inferInsert)["type"], plotId: string, expected: object) => {
    const key = type + ":" + plotId;
    return { ...record("label:" + key), code: key, type, plotId, expected };
  };
  const labels = [
    ...data.training.map((item) => ({
      ...plotLabel("ML_REFERENCE", seedUuid("plot:" + item.code), { label_class: item.label }),
      provenance: "FORESTIX_TRAIN" as const,
    })),
    ...plan.red.map((i) => plotLabel("DEFORESTATION_RISK", plannedPlot(i), { modelStatus: "RED" })),
    ...plan.overlapPairs.map(([a, b]) => plotLabel("POLYGON_OVERLAP", plannedPlot(a), { otherPlotId: plannedPlot(b) })),
    ...plan.noResult.map((i) => plotLabel("INSUFFICIENT_DATA", plannedPlot(i), { signal: "ML_NO_RESULT" })),
    ...plan.sharedPhones.map((group) => plotLabel("IDENTITY_GPS_ANOMALY", plots[group[0]].id, {
      farmerIds: group.map((i) => farmers[i].id), experimental: true,
    })),
    ...transactionLabels,
  ];

  await transact(db, async (tx) => {
    // The org insert is the concurrency gate. It and all seed rows commit together.
    const [created] = await tx.insert(s.organizations).values({
      id: organizationId, slug: "woodsense-demo", name: "WoodSense Demo Feed Co.",
      provenance: "SYNTHETIC", createdAt: at, updatedAt: at,
    }).onConflictDoNothing().returning();
    if (!created) {
      if (await existingSeed(tx) !== seedVersion) throw new Error("Demo organization already exists with a different ID or seed version.");
      return;
    }
    await tx.insert(s.roles).values(roleCodes.map((code) => ({ code, provenance: "SYNTHETIC" as const }))).onConflictDoNothing();
    const unowned = { createdBy: null };
    await tx.insert(s.suppliers).values([...network, factory, transporter].map((item) => ({ ...item, ...unowned })));
    await tx.insert(s.suppliers).values(collectors.map((item) => ({ ...item, ...unowned })));
    await tx.insert(s.users).values(people.map(({ role: _role, ...person }) => {
      // Only database columns are passed to the insert.
      void _role;
      return person;
    }));
    await tx.update(s.suppliers).set({ createdBy: admin }).where(eq(s.suppliers.organizationId, organizationId));
    await tx.insert(s.userRoles).values(people.map(({ id, role }) => ({ ...record("assignment:" + id), userId: id, role })));
    await tx.insert(s.cropSeasons).values(seasons);
    await tx.insert(s.systemSettings).values([policy, riskRules, {
      ...record("demo-seed-version"), key: "demo_seed", version: seedVersion, value: { seed },
      reason: "Demo seed version and RNG seed", effectiveAt: policy.effectiveAt,
    }]);
    await tx.insert(s.farmers).values(farmers);
    await seedFarmerAccount(tx, passwordHash);
    await tx.insert(s.vehicles).values(vehicles);
    await tx.insert(s.plots).values(plots);
    await tx.insert(s.plotVersions).values(plots.map((plot) => ({
      ...record("original:" + plot.id), plotId: plot.id, version: 1, geometry: plot.geometry,
      attributes: { code: plot.code, district: plot.district, areaRai: plot.areaRai },
      reason: "ข้อมูลตั้งต้น", changedBy: admin, provenance: plot.provenance,
    })));
    await tx.insert(s.evidenceFiles).values(evidence);
    await tx.insert(s.mlAnalysisResults).values(inputPlots.map((plot): typeof s.mlAnalysisResults.$inferInsert => ({
      ...record("original-result:" + plot.code), plotId: seedUuid("plot:" + plot.code), analyzedAt: at,
      provenance: plot.label ? "FORESTIX_TRAIN" : "MOCK", evidenceId: plot.label ? seedUuid("evidence:" + plot.code) : null,
      ...resultValues(plot.label ? plot.result : { ...plot.result, plot_id: codes.get(plot.code)! }, plot.label ? "OFFLINE" : "MOCK"),
    })));
    await tx.insert(s.reviewDecisions).values(plots.filter((plot) => plot.finalVerifiedStatus !== "PENDING").map((plot) => ({
      ...record("review:" + plot.id), plotId: plot.id, status: plot.finalVerifiedStatus!,
      reason: "ผลตรวจจำลองสำหรับชุดสาธิต", evidenceRefs: plot.provenance === "FORESTIX_TRAIN" ? [evidenceByPlot.get(plot.id)!] : [],
      decidedBy: reviewer, approvedBy: admin, approvedAt: at,
    })));
    await tx.insert(s.yieldQuotas).values(plots.flatMap((plot) => seasons.map((season) => {
      const capKg = quantity(Number(plot.areaRai) * 900);
      return {
        ...record(`quota:${plot.id}:${season.id}`), plotId: plot.id, seasonId: season.id, capKg,
        policyId: policy.id, quotaSourcePolicyVersion: 1,
        approvedQuotaKg: plot.procurementEligibility === "ELIGIBLE" ? capKg : "0",
        consumedKg: quantity(consumed.get(plot.id + ":" + season.id) ?? 0),
      };
    })));
    await tx.insert(s.lots).values(lots);
    await tx.insert(s.transactions).values(transactions);
    await tx.insert(s.lotTransfers).values(edges);
    await tx.insert(s.factoryIntakes).values(intakes);
    await tx.insert(s.stockLedger).values(movements);
    await tx.insert(s.groundTruthLabels).values(labels);
    await writeAudit(tx, {
      id: seedEvent, organizationId, actorId: admin, actorRoles: ["ADMIN"], action: "SEED_DEMO",
      entity: "organizations", entityId: organizationId, at, provenance: "SYNTHETIC",
      after: { plots: plots.length, transactions: transactions.length, labels: labels.length, version: seedVersion, seed },
    });
    await seedLandDocuments(tx);
    await refreshDetection(tx, engineContext);
  });
  return seedCounts(db);
}

export async function seedCounts(db: Database) {
  async function rows(table: PgTable, filter: SQL) {
    return (await db.select({ count: count() }).from(table).where(filter))[0].count;
  }
  const scoped = <T extends PgTable & { organizationId: typeof s.plots.organizationId }>(table: T) => rows(table, eq(table.organizationId, organizationId));
  const tenant = (table: PgTable) => rows(table, sql`organization_id = ${organizationId}`);
  const entries = await Promise.all([
    rows(s.organizations, eq(s.organizations.id, organizationId)), tenant(s.users), tenant(s.cropSeasons),
    scoped(s.plots),
    rows(s.plots, and(eq(s.plots.organizationId, organizationId), eq(s.plots.provenance, "FORESTIX_TRAIN"))!),
    rows(s.plots, and(eq(s.plots.organizationId, organizationId), eq(s.plots.provenance, "SYNTHETIC"))!),
    tenant(s.farmers),
    rows(s.suppliers, and(eq(s.suppliers.organizationId, organizationId), eq(s.suppliers.type, "COLLECTOR"))!),
    rows(s.suppliers, and(eq(s.suppliers.organizationId, organizationId), sql`${s.suppliers.type} in ('AGGREGATOR', 'SILO')`)!),
    rows(s.suppliers, and(eq(s.suppliers.organizationId, organizationId), eq(s.suppliers.type, "FACTORY"))!),
    tenant(s.vehicles), tenant(s.transactions), tenant(s.lots), tenant(s.lotTransfers), tenant(s.factoryIntakes),
    rows(s.stockLedger, and(eq(s.stockLedger.organizationId, organizationId), eq(s.stockLedger.movement, "OPENING"))!),
    tenant(s.mlAnalysisResults), tenant(s.evidenceFiles), tenant(s.reviewDecisions),
    rows(s.groundTruthLabels, and(eq(s.groundTruthLabels.organizationId, organizationId), eq(s.groundTruthLabels.type, "ML_REFERENCE"))!),
    rows(s.groundTruthLabels, and(eq(s.groundTruthLabels.organizationId, organizationId), eq(s.groundTruthLabels.provenance, "SYNTHETIC"))!),
    tenant(s.anomalyCases), tenant(s.riskAssessments),
  ]);
  const names = [
    "organizations", "users", "seasons", "plots", "forestixPlots", "syntheticPlots", "farmers", "collectors",
    "aggregatorsAndSilos", "factories", "vehicles", "transactions", "lots", "lotTransfers", "factoryIntakes",
    "stockOpenings", "modelResults", "evidenceFiles", "verifiedDecisions", "mlReferenceLabels", "syntheticAnomalyLabels", "anomalyCases", "riskAssessments",
  ];
  const [distribution] = await db.select({
    greenPlots: sql<number>`count(*) filter (where ${s.mlAnalysisResults.modelStatus} = 'GREEN')::int`,
    // Field-review result: the designed mix, before the land-title rule holds some plots back.
    eligibleGreenPlots: sql<number>`count(*) filter (where ${s.mlAnalysisResults.modelStatus} = 'GREEN'
      and ${s.plots.reviewEligibility} = 'ELIGIBLE')::int`,
    awaitingTitlePlots: sql<number>`count(*) filter (where ${s.plots.reviewEligibility} = 'ELIGIBLE'
      and ${s.plots.procurementEligibility} = 'PENDING_REVIEW')::int`,
  }).from(s.plots).innerJoin(s.mlAnalysisResults, eq(s.mlAnalysisResults.plotId, s.plots.id))
    .where(and(eq(s.plots.organizationId, organizationId), eq(s.mlAnalysisResults.analyzedAt, at)));
  const [purchases] = await db.select({
    purchases: count(),
    eligiblePurchases: sql<number>`count(*) filter (where ${s.plots.reviewEligibility} = 'ELIGIBLE')::int`,
  }).from(s.transactions).leftJoin(s.plots, eq(s.transactions.sourcePlotId, s.plots.id))
    .where(and(eq(s.transactions.organizationId, organizationId), eq(s.transactions.type, "PURCHASE")));
  return { ...Object.fromEntries(names.map((name, i) => [name, entries[i]])), ...distribution, ...purchases };
}

async function main() {
  loadEnvConfig(path.join(repoRoot, "apps", "web"), true);
  const password = seedPasswordSchema.safeParse(process.env.SEED_DEMO_PASSWORD);
  if (!password.success) throw new Error("Set SEED_DEMO_PASSWORD in apps/web/.env.local (10–72 UTF-8 bytes)");
  if (process.argv.includes("--reset")) await resetLocalDatabase();
  const connection = createDatabase();
  try {
    console.log("Seed counts:", JSON.stringify(await seedDatabase(connection.db, password.data)));
  } finally {
    await connection.close();
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === "seed.ts") {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message.split("\n")[0] : "Seed failed");
    process.exitCode = 1;
  });
}
