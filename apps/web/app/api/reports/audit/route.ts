import { csvResponse } from "@/server/reports/csv";
import { auditTrail } from "@/server/reports/service";

export function GET(request: Request) {
  return csvResponse("woodsense-audit", ["at", "actor", "role", "action", "entity", "entity_id", "before", "after"],
    async (db, actor) => {
      const query = Object.fromEntries(new URL(request.url).searchParams);
      const { items } = await auditTrail(db, actor, query, true);
      return items.map((row) => [row.at.toISOString(), row.actor, row.roles.join(", "), row.action, row.entity, row.entityId,
        JSON.stringify(row.before), JSON.stringify(row.after)]);
    });
}
