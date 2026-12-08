import { domainWrite } from "@/server/api/domain";
import { operatorRoles } from "@/server/auth/access";
import { assignCase, decideCase } from "@/server/review/service";

type Route = { params: Promise<{ id: string }> };

export function PATCH(request: Request, { params }: Route) {
  return domainWrite(request, operatorRoles, async (db, ctx, body) => assignCase(db, ctx, (await params).id, body));
}

export function POST(request: Request, { params }: Route) {
  return domainWrite(request, operatorRoles, async (db, ctx, body) => decideCase(db, ctx, (await params).id, body));
}
