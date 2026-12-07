import { domainRead, domainWrite } from "@/server/api/domain";
import { listAnomalies, resolveAnomaly } from "@/server/anomaly/service";
import { detectionRoles } from "@/server/domain/context";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return domainRead(request, async (db, actor) => (await listAnomalies(db, actor, { id })).items[0]);
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return domainWrite(request, detectionRoles, (db, ctx, input) => resolveAnomaly(db, ctx, id, input));
}
