import { domainRead, domainWrite } from "@/server/api/domain";
import { createPlot, listPlots } from "@/server/plots/service";
import { plotWriters } from "@/server/domain/context";

export async function GET(request: Request) {
  return domainRead(request, async (db, actor, query) => listPlots(db, actor, query));
}

export async function POST(request: Request) {
  return domainWrite(request, plotWriters, (db, ctx, input) => createPlot(db, ctx, input), { status: 201 });
}
