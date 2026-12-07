import { domainWrite } from "@/server/api/domain";
import { approveAdjustment } from "@/server/transactions/service";
import { settingsRoles } from "@/server/auth/access";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return domainWrite(request, settingsRoles, (db, ctx, input) => approveAdjustment(db, ctx, id, input));
}
