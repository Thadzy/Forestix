import Papa from "papaparse";
import { requireRole } from "../auth/access";
import { requestUser } from "../auth/request";
import { database, type Database } from "../db/client";
import { apiError } from "../http";
import { roleCodes, type Role } from "../../shared/domain";
import type { SessionUser } from "../auth/access";

export async function csvResponse(name: string, fields: string[], load: (db: Database, actor: SessionUser) => Promise<unknown[][]>,
  roles: readonly Role[] = roleCodes) {
  try {
    const actor = requireRole(await requestUser(), roles);
    const data = await load(database(), actor);
    return new Response("\uFEFF" + Papa.unparse({ fields, data }, { escapeFormulae: true }), { headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="' + name + '.csv"',
      "Cache-Control": "private, no-store",
    } });
  } catch (error) { return apiError(error); }
}
