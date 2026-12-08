import type { SessionUser } from "../auth/access";
import { pageQuery, type Reader } from "./context";
import { registry } from "./data";

export async function domainOptions(db: Reader, actor: SessionUser, input: unknown) {
  const { q, limit } = pageQuery.parse(input);
  const reg = await registry(db, actor);
  const select = <T extends { code: string }>(rows: T[], label: (row: T) => string) => rows
    .filter((row) => !q || (row.code + " " + label(row)).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.code.localeCompare(b.code)).slice(0, limit);
  return {
    seasons: select(reg.seasons, (row) => row.name),
    farmers: select(reg.farmers
      .map(({ id, code, name, supplierId, provenance }) => ({ id, code, name, supplierId, provenance })), (row) => row.name),
    suppliers: select(reg.suppliers, (row) => row.name),
    vehicles: select(reg.vehicles, (row) => row.registration),
  };
}
