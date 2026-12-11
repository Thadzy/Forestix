import Papa from "papaparse";
import { requireRole, requireStaff, staffRoles } from "../auth/access";
import { requestUser } from "../auth/request";
import { database, type Database } from "../db/client";
import { apiError } from "../http";
import type { Role } from "../../shared/domain";
import type { SessionUser } from "../auth/access";

export async function csvResponse(name: string, fields: string[], load: (db: Database, actor: SessionUser) => Promise<unknown[][]>,
  roles: readonly Role[] = staffRoles) {
  try {
    const actor = requireRole(requireStaff(await requestUser()), roles);
    const data = await load(database(), actor);
    return new Response("\uFEFF" + Papa.unparse({ fields, data }, { escapeFormulae: true }), { headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="' + name + '.csv"',
      "Cache-Control": "private, no-store",
    } });
  } catch (error) { return apiError(error); }
}
