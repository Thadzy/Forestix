import { domainRead } from "@/server/api/domain";
import { traceGraph } from "@/server/trace/service";

export async function GET(request: Request) {
  return domainRead(request, async (db, actor, query) => traceGraph(db, actor, query));
}
