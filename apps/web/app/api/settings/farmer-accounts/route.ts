import { domainWrite } from "@/server/api/domain";
import { settingsRoles } from "@/server/auth/access";
import { createFarmerAccount } from "@/server/auth/farmer-accounts";

export function POST(request: Request) {
  return domainWrite(request, settingsRoles, createFarmerAccount, { status: 201 });
}
