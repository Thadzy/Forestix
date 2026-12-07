import { domainRead, domainWrite } from "@/server/api/domain";
import { plotDetail, updatePlot } from "@/server/plots/service";
import { plotWriters } from "@/server/domain/context";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return domainRead(request, async (db, actor, query) => plotDetail(db, actor, id, query));
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return domainWrite(request, plotWriters, (db, ctx, input) => updatePlot(db, ctx, id, input));
}
