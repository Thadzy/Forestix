import { domainWrite } from "@/server/api/domain";
import { settingsRoles } from "@/server/auth/access";
import { updateFarmerAccount } from "@/server/auth/farmer-accounts";

type Route = { params: Promise<{ id: string }> };

export function PATCH(request: Request, { params }: Route) {
  return domainWrite(request, settingsRoles, async (db, ctx, input) => updateFarmerAccount(db, ctx, (await params).id, input));
}
