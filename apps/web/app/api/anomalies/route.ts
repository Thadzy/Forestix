import { domainRead } from "@/server/api/domain";
import { listAnomalies } from "@/server/anomaly/service";

export async function GET(request: Request) {
  return domainRead(request, async (db, actor, query) => listAnomalies(db, actor, query));
}
