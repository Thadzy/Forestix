import { domainRead } from "@/server/api/domain";
import { traceSearch } from "@/server/trace/service";

export async function GET(request: Request) {
  return domainRead(request, async (db, actor, query) => traceSearch(db, actor, query));
}
