import { domainRead } from "@/server/api/domain";
import { listQuotas } from "@/server/quota/service";

export async function GET(request: Request) {
  return domainRead(request, async (db, actor, query) => listQuotas(db, actor, query));
}
