import { domainWrite } from "@/server/api/domain";
import { settingsRoles } from "@/server/auth/access";
import { createPolicy } from "@/server/domain/policy";

export function POST(request: Request) {
  return domainWrite(request, settingsRoles, createPolicy, { status: 201 });
}
