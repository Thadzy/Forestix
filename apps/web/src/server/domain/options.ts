import type { SessionUser } from "../auth/access";
import { pageQuery, supplierNetwork, visiblePlot, type Reader } from "./context";
import { commerce, registry } from "./data";

export async function domainOptions(db: Reader, actor: SessionUser, input: unknown) {
  const { q, limit } = pageQuery.parse(input);
  const [reg, data, network] = await Promise.all([registry(db, actor), commerce(db, actor), supplierNetwork(db, actor)]);
  const seenVehicles = new Set(data.transactions.filter((row) => !network || network.has(row.supplierId)).map((row) => row.vehicleId));
  const select = <T extends { code: string }>(rows: T[], label: (row: T) => string) => rows
    .filter((row) => !q || (row.code + " " + label(row)).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.code.localeCompare(b.code)).slice(0, limit);
  return {
    seasons: select(reg.seasons, (row) => row.name),
    farmers: select(reg.farmers.filter((row) => visiblePlot(row.supplierId, network))
      .map(({ id, code, name, supplierId, provenance }) => ({ id, code, name, supplierId, provenance })), (row) => row.name),
    suppliers: select(reg.suppliers.filter((row) => !network || network.has(row.id)), (row) => row.name),
    vehicles: select(reg.vehicles.filter((row) => !network || network.has(row.supplierId) || seenVehicles.has(row.id)), (row) => row.registration),
  };
}
