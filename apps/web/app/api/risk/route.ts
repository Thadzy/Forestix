import { domainRead } from "@/server/api/domain";
import { listRisk } from "@/server/risk/service";

export async function GET(request: Request) {
  return domainRead(request, async (db, actor, query) => listRisk(db, actor, query));
}
