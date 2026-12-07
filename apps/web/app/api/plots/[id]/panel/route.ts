import { domainRead } from "@/server/api/domain";
import { plotPanel } from "@/server/plots/monitoring";
import { uuidQuery } from "@/server/domain/context";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return domainRead(request, (db, actor, query) => plotPanel(db, actor, id, uuidQuery.parse(query).seasonId));
}
