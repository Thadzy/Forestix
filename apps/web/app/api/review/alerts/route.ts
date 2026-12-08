import { z } from "zod";
import { domainRead } from "@/server/api/domain";
import { alertFeed } from "@/server/review/alerts";

export function GET(request: Request) {
  return domainRead(request, async (db, actor, query) => {
    const since = z.iso.datetime().optional().parse(query.since);
    return alertFeed(db, actor, since ? new Date(since) : undefined);
  });
}
