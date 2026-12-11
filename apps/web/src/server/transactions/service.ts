import { randomUUID } from "node:crypto";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { openStatuses, refreshDetection } from "../anomaly/service";
import { findingKey } from "../anomaly/detectors";
import { orgScope, requireDifferentConfirmer, type SessionUser } from "../auth/access";
import type { Database, Transaction } from "../db/client";
import { anomalyCases, factoryIntakes, lots, lotTransfers, transactions, yieldQuotas } from "../db/schema";
import {
  audit, bangkokDate, conflict, detectionRoles, grams, invalid, kg, missing, mutate, ownedBy, page, pageQuery,
  permitsSupplierWrite, transactionWriters, uuidQuery, weightSql, type Mutation, type Reader,
} from "../domain/context";
import { commerce, indexById, posted, registry, type Commerce, type Registry, type TxnRow } from "../domain/data";
import { procurement } from "../domain/policy";
import { RequestError } from "../http";
import { pendingEligibilityLabel, quotaKey, quotaStorage, salesEligibility } from "../quota/service";
import { linkedTransfers, netWeights, txnOrder } from "../trace/engine";
import { compareTransactionCodes, transactionCode, transactionSequence } from "./codes";
import { createSchema, digest, documentHash, normalizeRef, reasonSchema, remedySchema, txnQueryFields, type CreateTransaction, type Remedy } from "./contracts";
import { post, postCorrection } from "./posting";

export async function transactionState(db: Reader, actor: SessionUser) {
  const [reg, data, policy] = await Promise.all([registry(db, actor), commerce(db, actor), procurement(db, actor)]);
  const lastCode = data.transactions.reduce((last, { code }) => Math.max(last, transactionSequence(code)), 0);
  return buildState(reg, data, policy, lastCode + 1);
}

function buildState(reg: Registry, data: Commerce, policy: Awaited<ReturnType<typeof procurement>>, nextCode: number) {
  return {
    reg, data, policy, nextCode, suppliers: indexById(reg.suppliers), plots: indexById(reg.plots), lots: indexById(data.lots),
    vehicles: indexById(reg.vehicles), seasons: indexById(reg.seasons),
    references: new Map(data.transactions.filter((row) => row.externalRef).map((row) => [normalizeRef(row.externalRef!), row])),
    hashes: new Map([...data.transactions].sort((a, b) => txnOrder(b, a)).filter((row) => !row.refTransactionId)
      .map((row) => [row.documentHash, row])),
    consumed: new Map(data.quotas.map((row) => [quotaKey(row.plotId, row.seasonId), grams(row.consumedKg)])),
  };
}
type State = Awaited<ReturnType<typeof transactionState>>;

export async function transactionWriteState(db: Reader, actor: SessionUser, rows: CreateTransaction[]): Promise<State> {
  const ids = (keys: (keyof CreateTransaction)[]) => [...new Set(rows.flatMap((row) =>
    keys.flatMap((key) => typeof row[key] === "string" ? [row[key] as string] : [])))];
  const plotIds = ids(["sourcePlotId"]);
  const seasonIds = ids(["seasonId"]);
  const lotIds = ids(["lotId", "sourceLotId", "targetLotId"]);
  const refs = new Set(ids(["externalRef"]).map(normalizeRef));
  const hashes = [...new Set(rows.map(documentHash))];
  const [reg, policy, selectedLots, peers, quotas, [sequence], reachableEdges] = await Promise.all([
    registry(db, actor, { plotIds, seasonIds, supplierIds: ids(["supplierId", "counterpartyId"]),
      vehicleIds: ids(["vehicleId"]), validationOnly: true }),
    procurement(db, actor),
    lotIds.length ? db.select().from(lots).where(and(orgScope(lots.organizationId, actor), inArray(lots.id, lotIds))) : [],
    db.select().from(transactions).where(and(orgScope(transactions.organizationId, actor),
      or(inArray(transactions.externalRef, [...refs]), inArray(transactions.documentHash, hashes)))),
    plotIds.length ? db.select().from(yieldQuotas).where(and(orgScope(yieldQuotas.organizationId, actor),
      inArray(yieldQuotas.plotId, plotIds), inArray(yieldQuotas.seasonId, seasonIds))) : [],
    db.select({ last: sql<string | null>`max(substring(${transactions.code} from '^TXN-([0-9]+)$')::numeric)` })
      .from(transactions).where(orgScope(transactions.organizationId, actor)),
    // The cycle check follows all descendants of an explicitly selected transfer target.
    loadTransferEdges(db, actor, rows),
  ]);
  const peerIds = peers.filter((row) => row.externalRef && refs.has(row.externalRef)).map(({ id }) => id);
  const referenceEdges = peerIds.length ? await db.select().from(lotTransfers).where(and(
    orgScope(lotTransfers.organizationId, actor), inArray(lotTransfers.transactionId, peerIds),
  )) : [];
  const edges = [...indexById([...reachableEdges, ...referenceEdges]).values()];
  return buildState(reg, { lots: selectedLots, transactions: peers, quotas, edges, ledger: [], intakes: [] },
    policy, Number(sequence.last ?? 0) + 1);
}

async function loadTransferEdges(db: Reader, actor: SessionUser, rows: CreateTransaction[]) {
  const targets = [...new Set(rows.flatMap(({ type, targetLotId }) => type === "TRANSFER" && targetLotId ? [targetLotId] : []))];
  if (!targets.length) return [];
  const descendants = sql`with recursive reachable(id) as (
    select ${lots.id} from ${lots} where ${and(orgScope(lots.organizationId, actor), inArray(lots.id, targets))}
    union
    select ${lotTransfers.childLotId} from ${lotTransfers}
      join reachable on ${lotTransfers.parentLotId} = reachable.id
      where ${orgScope(lotTransfers.organizationId, actor)}
  ) select id from reachable`;
  return db.select().from(lotTransfers).where(and(orgScope(lotTransfers.organizationId, actor),
    sql`${lotTransfers.parentLotId} in (${descendants})`));
}
type Warning = { code: string; message: string; kg?: number; transactionId?: string };

function validateCreate(state: State, actor: SessionUser, row: CreateTransaction) {
  const { type, supplierId, counterpartyId, sourcePlotId, lotId, sourceLotId, targetLotId, vehicleId, seasonId } = row;
  if (!permitsSupplierWrite(actor)) throw new RequestError(403, "คุณไม่มีสิทธิ์บันทึกธุรกรรมของผู้ค้านี้");
  const supplier = state.suppliers.get(supplierId);
  const counterparty = counterpartyId ? state.suppliers.get(counterpartyId) : undefined;
  const plot = sourcePlotId ? state.plots.get(sourcePlotId) : undefined;
  const season = state.seasons.get(seasonId);
  const [lot, sourceLot, targetLot] = [lotId, sourceLotId, targetLotId].map((id) => id ? state.lots.get(id) : undefined);
  if (!supplier || !season || counterpartyId && !counterparty || sourcePlotId && !plot || vehicleId && !state.vehicles.has(vehicleId)
    || lotId && !lot || sourceLotId && !sourceLot || targetLotId && !targetLot) throw missing("ไม่พบข้อมูลอ้างอิงของธุรกรรม");
  if ([lot, sourceLot, targetLot].some((item) => item && item.seasonId !== seasonId)) throw invalid("ล็อตอยู่คนละฤดูกาล");
  const localDay = bangkokDate(new Date(row.occurredAt));
  if (localDay < season.startsOn || localDay > season.endsOn) throw invalid("วันที่ธุรกรรมอยู่นอกฤดูกาล");
  if (lot && lot.holderId !== supplierId) throw invalid("ล็อตไม่อยู่กับผู้ค้าที่ระบุ");
  if (type === "PURCHASE") {
    if (supplier.type !== "COLLECTOR" || sourceLot || targetLot || counterparty || plot && plot.farmer?.supplierId !== supplierId) {
      throw invalid("ผู้รับซื้อ ล็อต หรือแปลงต้นทางไม่ตรงกับธุรกรรมรับซื้อ");
    }
  } else if (type === "TRANSFER") {
    if (!lot || !counterparty || sourceLot || plot || targetLot?.holderId !== undefined && targetLot.holderId !== counterpartyId
      || lot.id === targetLot?.id || supplier.type === "FACTORY" || counterparty.type === "FACTORY") {
      throw invalid("กรุณาระบุล็อตต้นทางและผู้รับโอนที่ตรงกับล็อตปลายทาง");
    }
    const pending = targetLot ? [targetLot.id] : [];
    const visited = new Set<string>();
    while (pending.length) {
      const id = pending.pop()!;
      if (id === lot.id) throw invalid("การโอนนี้จะทำให้เส้นทางล็อตวนกลับ");
      if (visited.has(id)) continue;
      visited.add(id);
      pending.push(...state.data.edges.filter((edge) => edge.parentLotId === id).map((edge) => edge.childLotId));
    }
  } else if (supplier.type !== "FACTORY" || targetLot || plot || counterpartyId === supplierId
    || sourceLot && (!counterpartyId || sourceLot.holderId !== counterpartyId)) {
    throw invalid("กรุณาระบุโรงงานและล็อตต้นทางที่ตรงกับผู้ส่ง");
  }
  return { plot, lot, sourceLot, targetLot };
}

export function previewRow(state: State, actor: SessionUser, input: unknown) {
  const row = createSchema.parse(input);
  const related = validateCreate(state, actor, row);
  const hash = documentHash(row);
  const ref = row.externalRef ? normalizeRef(row.externalRef) : undefined;
  const existing = ref ? state.references.get(ref) : undefined;
  const peer = state.hashes.get(hash);
  const plot = related.plot;
  const quota = plot ? quotaStorage(plot, state.policy) : undefined;
  const consumed = plot ? state.consumed.get(quotaKey(plot.id, row.seasonId)) ?? 0 : 0;
  const excess = quota ? Math.max(0, consumed + grams(row.weightKg) - quota.cap) : 0;
  const warnings: Warning[] = [];
  if (existing) warnings.push({ code: "EXTERNAL_REF_EXISTS", message: "เลขอ้างอิงภายนอกซ้ำ" });
  if (peer) warnings.push({ code: "SAME_DOCUMENT_HASH", message: "พบลายนิ้วมือเอกสารซ้ำ",
    ...(permitsSupplierWrite(actor) ? { transactionId: peer.id } : {}) });
  const eligibility = plot && salesEligibility(plot);
  if (eligibility === "INELIGIBLE") warnings.push({ code: "PLOT_NOT_ELIGIBLE", message: "แปลงไม่มีสิทธิ์รับซื้อ" });
  if (eligibility === "PROVISIONAL") warnings.push({ code: "SALES_ON_PENDING_PLOT", message: pendingEligibilityLabel });
  if (excess) warnings.push({ code: "OVER_QUOTA", message: "ยอดจะเกินเพดานผลผลิต", kg: kg(excess) });
  if (row.type === "PURCHASE" && !plot || row.type === "INTAKE" && !related.sourceLot) {
    warnings.push({ code: "MISSING_TRACEABILITY", message: "ข้อมูลแปลงหรือล็อตต้นทางขาดหาย" });
  }
  return { row, ...related, hash, ref, existing, peer, blocked: !!(excess && !peer && state.policy.block_over_quota), warnings };
}

export async function previewTransaction(db: Reader, actor: SessionUser, input: unknown) {
  const payload = createSchema.parse(input);
  const { warnings, blocked, hash } = previewRow(await transactionWriteState(db, actor, [payload]), actor, payload);
  return { warnings, blocked, documentHash: hash };
}

export async function insertLot(tx: Transaction, ctx: Mutation, holderId: string, seasonId: string, customCode?: string) {
  const id = randomUUID();
  const [lot] = await tx.insert(lots).values({
    ...ownedBy(ctx), id, code: customCode ?? "LOT-" + id, holderId, seasonId,
  }).onConflictDoNothing({ target: [lots.organizationId, lots.code] }).returning();
  if (!lot) throw conflict("รหัสล็อตซ้ำ");
  await audit(tx, ctx, "CREATE_LOT", "lots", lot.id, lot);
  return lot;
}

type Planned = ReturnType<typeof previewRow>;
export function advancePreview(state: State, plan: Planned, record: TxnRow, includeVolume = true) {
  state.data.transactions.push(record);
  if (plan.ref) state.references.set(plan.ref, record);
  if (!plan.peer) state.hashes.set(plan.hash, record);
  if (includeVolume && plan.plot && posted(record)) {
    const key = quotaKey(plan.plot.id, record.seasonId);
    state.consumed.set(key, (state.consumed.get(key) ?? 0) + grams(record.weightKg));
  }
}

export function assertCanInsertTransaction(plan: Planned) {
  const { row, blocked, warnings } = plan;
  if (plan.existing) throw conflict("เลขอ้างอิงภายนอกซ้ำ");
  if (blocked) throw invalid("นโยบายระงับรายการที่เกินโควตา");
  if (warnings.some(({ code }) => code !== "SAME_DOCUMENT_HASH" && code !== "SALES_ON_PENDING_PLOT") && !row.acknowledgeWarnings) {
    throw invalid("กรุณารับทราบคำเตือนก่อนบันทึกธุรกรรม");
  }
}

export async function insertTransaction(tx: Transaction, ctx: Mutation, state: State, plan: Planned) {
  const { row, peer, ref, hash, plot, warnings } = plan;
  const autoLot = async (holderId: string) => {
    const result = await insertLot(tx, ctx, holderId, row.seasonId);
    return result;
  };
  const ownLot = plan.lot ?? await autoLot(row.supplierId);
  const source = row.type === "TRANSFER" ? ownLot : plan.sourceLot;
  const target = row.type === "TRANSFER" ? plan.targetLot ?? await autoLot(row.counterpartyId!) : ownLot;
  const id = randomUUID();
  const [txn] = await tx.insert(transactions).values({
    ...ownedBy(ctx), id, code: transactionCode(state.nextCode), type: row.type, status: peer ? "SUSPECTED_DUPLICATE" : "ACTIVE",
    supplierId: row.supplierId, counterpartyId: row.counterpartyId, sourcePlotId: row.sourcePlotId,
    lotId: ownLot.id, vehicleId: row.vehicleId, seasonId: row.seasonId, occurredAt: new Date(row.occurredAt),
    weightKg: weightSql(grams(row.weightKg)), moisturePct: row.moisturePct?.toFixed(2),
    externalRef: ref, documentHash: hash, documentNumber: row.documentNumber,
  }).returning();
  const link = source ? await tx.insert(lotTransfers).values({
    ...ownedBy(ctx), transactionId: txn.id, parentLotId: source.id, childLotId: target.id,
    kind: row.type === "INTAKE" ? "SPLIT" : source.holderId === target.holderId ? "MOVE" : "MERGE", quantityKg: txn.weightKg,
  }).returning() : [];
  if (link.length) await audit(tx, ctx, "LINK_LOTS", "lot_transfers", link[0].id, link[0]);
  if (row.type === "INTAKE") {
    const [intake] = await tx.insert(factoryIntakes).values({
      ...ownedBy(ctx), transactionId: txn.id, factoryId: row.supplierId, lotId: target.id, weightKg: txn.weightKg,
    }).returning();
    await audit(tx, ctx, "CREATE_INTAKE", "factory_intakes", intake.id, intake);
  }
  if (!peer) await post(tx, ctx, txn, plot, [
    ...(source ? [{ lotId: source.id, holderId: source.holderId, movement: "OUT" as const }] : []),
    { lotId: target.id, holderId: target.holderId, movement: "IN" },
  ], row.acknowledgeWarnings);
  await audit(tx, ctx, "CREATE_TRANSACTION", "transactions", txn.id, { ...txn, ...(warnings.length ? { warnings } : {}) });
  state.lots.set(ownLot.id, ownLot);
  state.lots.set(target.id, target);
  if (link.length) state.data.edges.push(link[0]);
  advancePreview(state, plan, txn);
  state.nextCode++;
  return { transaction: txn, warnings };
}

export function createTransaction(db: Database, ctx: Mutation, input: unknown, requireAcknowledgement = false) {
  const payload = createSchema.parse(input);
  return mutate(db, ctx, transactionWriters, async (tx) => {
    const state = await transactionWriteState(tx, ctx.actor, [payload]);
    const plan = previewRow(state, ctx.actor, payload);
    if (requireAcknowledgement && !plan.existing && !plan.blocked && plan.warnings.length && !payload.acknowledgeWarnings) {
      throw invalid("กรุณารับทราบคำเตือนก่อนบันทึกธุรกรรม");
    }
    assertCanInsertTransaction(plan);
    const result = await insertTransaction(tx, ctx, state, plan);
    await refreshDetection(tx, ctx, payload.seasonId, [result.transaction]);
    return result;
  });
}

function originalTransaction(state: State, id: string) {
  const txn = state.data.transactions.find((row) => row.id === id);
  if (!txn || txn.refTransactionId) throw missing("ไม่พบธุรกรรมต้นฉบับ");
  return txn;
}

function remedyDelta(state: State, original: TxnRow, payload: Remedy) {
  const available = netWeights(state.data).get(original.id) ?? 0;
  const cancelled = state.data.transactions.some((row) => row.refTransactionId === original.id && row.type === "CANCELLATION" && posted(row));
  if (available <= 0 || cancelled) throw conflict("ธุรกรรมนี้ไม่มียอดคงเหลือให้แก้ไข");
  const delta = payload.kind === "CANCELLATION" ? -available
    : payload.kind === "RETURN" ? -grams(payload.weightKg!) : grams(payload.weightKg!);
  if (available + delta < 0) throw invalid("น้ำหนักที่หักมากกว่ายอดธุรกรรมคงเหลือ");
  return delta;
}

async function addCorrection(tx: Transaction, ctx: Mutation, state: State, original: TxnRow, payload: Remedy) {
  const delta = remedyDelta(state, original, payload);
  const date = payload.occurredAt ? new Date(payload.occurredAt) : new Date(Math.max(Date.now(), +original.occurredAt));
  if (date < original.occurredAt) throw invalid("วันที่แก้ไขต้องไม่มาก่อนธุรกรรมต้นฉบับ");
  const id = randomUUID();
  const ref = payload.externalRef ? normalizeRef(payload.externalRef) : null;
  if (ref && state.references.has(ref)) throw conflict("เลขอ้างอิงภายนอกซ้ำ");
  const isAdjustment = payload.kind === "ADJUSTMENT";
  const pending = isAdjustment;
  const [row] = await tx.insert(transactions).values({
    ...ownedBy(ctx), id, code: transactionCode(state.nextCode), type: payload.kind, supplierId: original.supplierId,
    sourcePlotId: original.sourcePlotId, lotId: original.lotId, counterpartyId: original.counterpartyId, vehicleId: original.vehicleId,
    seasonId: original.seasonId, refTransactionId: original.id, weightKg: weightSql(isAdjustment ? delta : Math.abs(delta)),
    status: pending ? "PENDING_APPROVAL" : "ACTIVE", occurredAt: date, reason: payload.reason, externalRef: ref,
    documentHash: digest([original.id, payload.kind, id]),
  }).returning();
  if (!pending) await postCorrection(tx, ctx, row, original,
    original.sourcePlotId ? state.plots.get(original.sourcePlotId) : undefined, delta, payload.acknowledgeWarnings);
  await audit(tx, ctx, "CREATE_" + payload.kind, "transactions", row.id, row);
  return row;
}

export function correctTransaction(db: Database, ctx: Mutation, id: unknown, input: unknown) {
  const txnId = z.uuid().parse(id);
  const payload = remedySchema.parse(input);
  return mutate(db, ctx, transactionWriters, async (tx) => {
    const state = await transactionState(tx, ctx.actor);
    const base = originalTransaction(state, txnId);
    if (!permitsSupplierWrite(ctx.actor)) throw missing("ไม่พบธุรกรรมต้นฉบับ");
    const row = await addCorrection(tx, ctx, state, base, payload);
    await refreshDetection(tx, ctx, base.seasonId);
    return row;
  });
}

const approveSchema = z.object({ reason: reasonSchema, acknowledgeWarnings: z.boolean().default(false) });
export function approveAdjustment(db: Database, ctx: Mutation, id: unknown, input: unknown) {
  const txnId = z.uuid().parse(id);
  const payload = approveSchema.parse(input);
  return mutate(db, ctx, transactionWriters, async (tx) => {
    const state = await transactionState(tx, ctx.actor);
    const row = state.data.transactions.find((entry) => entry.id === txnId && entry.type === "ADJUSTMENT");
    if (!row?.refTransactionId) throw missing("ไม่พบรายการปรับยอด");
    if (row.status !== "PENDING_APPROVAL") throw conflict("รายการนี้ไม่อยู่ระหว่างรออนุมัติ");
    requireDifferentConfirmer(ctx.actor, row.createdBy);
    const base = originalTransaction(state, row.refTransactionId);
    const delta = remedyDelta(state, base, { kind: "ADJUSTMENT", weightKg: Number(row.weightKg), ...payload });
    const [approved] = await tx.update(transactions).set({
      status: "ACTIVE", approvedBy: ctx.actor.id, updatedAt: new Date(),
    }).where(and(orgScope(transactions.organizationId, ctx.actor), eq(transactions.id, txnId))).returning();
    await postCorrection(tx, ctx, approved, base, base.sourcePlotId ? state.plots.get(base.sourcePlotId) : undefined,
      delta, payload.acknowledgeWarnings);
    await audit(tx, ctx, "APPROVE_ADJUSTMENT", "transactions", row.id, { ...approved, approvalReason: payload.reason }, row);
    await refreshDetection(tx, ctx, base.seasonId);
    return approved;
  });
}

const duplicateSchema = approveSchema.extend({ decision: z.enum(["DISTINCT", "DUPLICATE"]) });
export function reviewDuplicate(db: Database, ctx: Mutation, id: unknown, input: unknown) {
  const txnId = z.uuid().parse(id);
  const payload = duplicateSchema.parse(input);
  return mutate(db, ctx, detectionRoles, async (tx) => {
    const state = await transactionState(tx, ctx.actor);
    const base = originalTransaction(state, txnId);
    if (base.duplicateDecision === payload.decision) return base;
    if (base.duplicateDecision || !(base.status === "SUSPECTED_DUPLICATE" || state.data.transactions.some(
      (row) => row.id !== txnId && row.documentHash === base.documentHash && (+row.createdAt < +base.createdAt
        || +row.createdAt === +base.createdAt && compareTransactionCodes(row.code, base.code) < 0)))) {
      throw conflict("รายการไม่ได้อยู่ระหว่างตรวจสอบเอกสารซ้ำ");
    }
    const plot = base.sourcePlotId ? state.plots.get(base.sourcePlotId) : undefined;
    if (payload.decision === "DISTINCT" && base.status === "SUSPECTED_DUPLICATE") {
      const edge = linkedTransfers(state.data).find((row) => row.txn?.id === base.id);
      const source = edge && state.lots.get(edge.parentLotId);
      const target = edge ? state.lots.get(edge.childLotId) : base.lotId ? state.lots.get(base.lotId) : undefined;
      if (!target) throw missing("ไม่พบล็อตที่ต้องบันทึกเข้าบัญชี");
      await post(tx, ctx, base, plot, [
        ...(source ? [{ lotId: source.id, holderId: source.holderId, movement: "OUT" as const }] : []),
        { lotId: target.id, holderId: target.holderId, movement: "IN" },
      ], payload.acknowledgeWarnings);
    }
    if (payload.decision === "DUPLICATE" && base.status === "ACTIVE" && (netWeights(state.data).get(base.id) ?? 0) > 0) {
      await addCorrection(tx, ctx, state, base, { kind: "CANCELLATION", ...payload });
    }
    const [updated] = await tx.update(transactions).set({ duplicateDecision: payload.decision, updatedAt: new Date() })
      .where(and(eq(transactions.id, base.id), orgScope(transactions.organizationId, ctx.actor))).returning();
    await audit(tx, ctx, "REVIEW_DUPLICATE", "transactions", base.id, { ...updated, reviewReason: payload.reason }, base);
    const caseScope = and(orgScope(anomalyCases.organizationId, ctx.actor),
      eq(anomalyCases.dedupeKey, findingKey("DUPLICATE_TRANSACTION", [base.id], base.seasonId)),
      inArray(anomalyCases.status, openStatuses));
    const [duplicateCase] = await tx.select().from(anomalyCases).where(caseScope);
    if (duplicateCase) {
      const [resolved] = await tx.update(anomalyCases).set({
        status: payload.decision === "DISTINCT" ? "RESOLVED_FALSE_POSITIVE" : "RESOLVED_CONFIRMED", updatedAt: new Date(),
      }).where(caseScope).returning();
      await audit(tx, ctx, "RESOLVE_DUPLICATE_CASE", "anomaly_cases", resolved.id, { ...resolved, reason: payload.reason }, duplicateCase);
    }
    await refreshDetection(tx, ctx, base.seasonId);
    return updated;
  });
}

export const transactionQuery = pageQuery.extend(uuidQuery.shape).extend(txnQueryFields).extend({
  id: z.uuid().optional(),
  sort: z.enum(["date", "dateAsc", "weight", "weightAsc", "code", "codeDesc"]).default("date"),
})
  .refine(({ from, to }) => !from || !to || from <= to);

export async function listTransactions(db: Reader, actor: SessionUser, input: unknown) {
  const query = transactionQuery.parse(input);
  const state = await transactionState(db, actor);
  if (query.seasonId && !state.seasons.has(query.seasonId)) throw missing("ไม่พบฤดูกาล");
  const all = state.data.transactions;
  const byId = indexById(all);
  const net = query.id ? netWeights(state.data) : undefined;
  const groups = new Map<string, string[]>();
  for (const row of all) groups.set(row.documentHash, [...(groups.get(row.documentHash) ?? []), row.id]);
  const cancellations = new Set(all.filter((row) => row.type === "CANCELLATION" && posted(row)).map((row) => row.refTransactionId));
  const rows = all.sort((a, b) => txnOrder(b, a)).map((row) => {
    const plot = row.sourcePlotId ? state.plots.get(row.sourcePlotId) : undefined;
    const supplier = state.suppliers.get(row.supplierId);
    const counterparty = row.counterpartyId ? state.suppliers.get(row.counterpartyId) : undefined;
    const lot = row.lotId ? state.lots.get(row.lotId) : undefined;
    const peers = groups.get(row.documentHash)!.filter((id) => id !== row.id);
    const effectiveStatus = row.duplicateDecision === "DUPLICATE" ? "DUPLICATE" : cancellations.has(row.id) ? "CANCELLED"
      : row.duplicateDecision === "DISTINCT" ? "ACTIVE" : row.status;
    return {
      ...row, counterpartyId: counterparty?.id ?? null, sourcePlotId: plot?.id ?? null, lotId: lot?.id ?? null, effectiveStatus,
      supplier: supplier ? { id: supplier.id, code: supplier.code, name: supplier.name } : null,
      counterparty: counterparty ? { id: counterparty.id, code: counterparty.code, name: counterparty.name } : null,
      plot: plot ? { id: plot.id, code: plot.code } : null, lot: lot ? { id: lot.id, code: lot.code } : null,
      farmer: plot?.farmer ? { id: plot.farmer.id, name: plot.farmer.name } : null,
      duplicate: row.duplicateDecision !== "DISTINCT" && (peers.length > 0 || row.status === "SUSPECTED_DUPLICATE"),
      duplicatePeerIds: peers,
      ...(query.id ? {
        canApprove: row.status === "PENDING_APPROVAL" && !!row.createdBy && row.createdBy !== actor.id && permitsSupplierWrite(actor),
        canCorrect: !row.refTransactionId && effectiveStatus === "ACTIVE" && (net?.get(row.id) ?? 0) > 0
          && permitsSupplierWrite(actor),
        canReviewDuplicate: !row.refTransactionId && !row.duplicateDecision && (row.status === "SUSPECTED_DUPLICATE"
          || peers.some((id) => {
            const peer = byId.get(id)!;
            return +peer.createdAt < +row.createdAt || +peer.createdAt === +row.createdAt && compareTransactionCodes(peer.code, row.code) < 0;
          })),
        duplicatePeers: peers.map((id) => ({ id, code: byId.get(id)!.code })),
        original: row.refTransactionId ? { id: row.refTransactionId, code: byId.get(row.refTransactionId)?.code } : null,
        history: all.filter((entry) => entry.refTransactionId === (row.refTransactionId ?? row.id))
        .sort(txnOrder).map(({ id, type, reason, status, occurredAt, weightKg }) => ({ id, type, reason, status, occurredAt, weightKg })) } : {}),
    };
  }).filter((row) => {
    const day = new Date(+row.occurredAt + 7 * 3_600_000).toISOString().slice(0, 10);
    return (!query.id || row.id === query.id) && (!query.seasonId || row.seasonId === query.seasonId)
      && (!query.type || row.type === query.type) && (!query.status || row.effectiveStatus === query.status)
      && (!query.supplierId || row.supplierId === query.supplierId) && (!query.plotId || row.sourcePlotId === query.plotId)
      && (!query.lotId || row.lotId === query.lotId) && (!query.duplicate || row.duplicate === (query.duplicate === "true"))
      && (!query.from || day >= query.from) && (!query.to || day <= query.to)
      && (!query.q || [row.id, row.code, row.externalRef, row.supplier?.name, row.supplier?.code, row.plot?.code, row.counterparty?.name, row.farmer?.name]
        .join(" ").toLowerCase().includes(query.q.toLowerCase()));
  });
  const sorts = {
    date: (a: TxnRow, b: TxnRow) => txnOrder(b, a), dateAsc: txnOrder,
    weight: (a: TxnRow, b: TxnRow) => Number(b.weightKg) - Number(a.weightKg),
    weightAsc: (a: TxnRow, b: TxnRow) => Number(a.weightKg) - Number(b.weightKg),
    code: (a: TxnRow, b: TxnRow) => compareTransactionCodes(a.code, b.code),
    codeDesc: (a: TxnRow, b: TxnRow) => compareTransactionCodes(b.code, a.code),
  };
  rows.sort(sorts[query.sort]);
  if (query.id && !rows.length) throw missing("ไม่พบธุรกรรม");
  return page(rows, query);
}

export async function listLots(db: Reader, actor: SessionUser, input: unknown) {
  const query = pageQuery.extend(uuidQuery.shape).extend({ holderId: z.uuid().optional() }).parse(input);
  const data = await commerce(db, actor, query.seasonId);
  return page(data.lots.filter((row) => (!query.holderId || row.holderId === query.holderId)
    && (!query.q || row.code.toLowerCase().includes(query.q.toLowerCase()))).sort((a, b) => a.code.localeCompare(b.code)), query);
}

export function createLot(db: Database, ctx: Mutation, input: unknown) {
  const row = z.object({
    code: z.string().trim().min(1).max(100), holderId: z.uuid(), seasonId: z.uuid(),
  }).parse(input);
  return mutate(db, ctx, transactionWriters, async (tx) => {
    const state = await transactionState(tx, ctx.actor);
    if (!state.suppliers.has(row.holderId) || !state.seasons.has(row.seasonId)
      || !permitsSupplierWrite(ctx.actor)) throw missing("ไม่พบผู้ค้าหรือฤดูกาล");
    return insertLot(tx, ctx, row.holderId, row.seasonId, row.code);
  });
}
