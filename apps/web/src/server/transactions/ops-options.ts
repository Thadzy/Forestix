import type { SessionUser } from "../auth/access";
import { permitsSupplierWrite, supplierNetwork, visiblePlot, type Reader } from "../domain/context";
import { commerce, registry } from "../domain/data";
import { procurement } from "../domain/policy";
import { quotaKey, quotaSummary } from "../quota/service";

export async function transactionOptions(db: Reader, actor: SessionUser) {
  const [reg, data, network, policy] = await Promise.all([
    registry(db, actor), commerce(db, actor), supplierNetwork(db, actor), procurement(db, actor),
  ]);
  const parent = reg.suppliers.find((row) => row.id === actor.supplierId)?.parentSupplierId;
  const quotas = new Map(data.quotas.map((row) => [quotaKey(row.plotId, row.seasonId), row]));
  const sort = <T extends { code: string }>(rows: T[]) => rows.sort((a, b) => a.code.localeCompare(b.code));
  return {
    seasons: reg.seasons.map(({ id, code, name, startsOn, endsOn }) => ({ id, code, name, startsOn, endsOn })),
    suppliers: sort(reg.suppliers.filter((row) => !network || network.has(row.id) || row.id === parent)
      .map(({ id, code, name, type }) => ({ id, code, name, type, visible: !network || network.has(id), own: permitsSupplierWrite(actor, id),
        intake: permitsSupplierWrite(actor, id, "INTAKE"), purchase: permitsSupplierWrite(actor, id, "PURCHASE"), transfer: permitsSupplierWrite(actor, id, "TRANSFER") }))),
    vehicles: sort(reg.vehicles.filter((r) => !network || network.has(r.supplierId)).map(({ id, code, registration }) => ({ id, code, registration }))),
    lots: sort(data.lots.filter((r) => !network || network.has(r.holderId)).map(({ id, code, holderId, seasonId }) => ({ id, code, holderId, seasonId }))),
    plots: sort(reg.plots.filter((r) => visiblePlot(r.farmer?.supplierId, network)).map((plot) => ({
      id: plot.id, code: plot.code, supplierId: plot.farmer?.supplierId, model: plot.model?.modelStatus ?? null,
      eligibility: plot.procurementEligibility, quotas: Object.fromEntries(reg.seasons.map(({ id }) => {
        const quota = quotaSummary(plot, id, policy, quotas.get(quotaKey(plot.id, id)));
        return [id, { cap: quota.capKg - quota.consumedKg, remaining: quota.remainingKg }];
      })),
    }))),
  };
}
export type TransactionOptions = Awaited<ReturnType<typeof transactionOptions>>;
