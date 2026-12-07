import { domainWrite } from "@/server/api/domain";
import { reviewDuplicate } from "@/server/transactions/service";
import { detectionRoles } from "@/server/domain/context";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return domainWrite(request, detectionRoles, (db, ctx, input) => reviewDuplicate(db, ctx, id, input));
}
