import { domainRead } from "@/server/api/domain";
import { domainOptions } from "@/server/domain/options";

export async function GET(request: Request) {
  return domainRead(request, async (db, actor, query) => domainOptions(db, actor, query));
}
