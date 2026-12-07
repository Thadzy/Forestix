import { domainRead, domainWrite } from "@/server/api/domain";
import { addDataEntity, listDataEntities } from "@/server/domain/data-management";
import { transactionWriters } from "@/server/domain/context";
import { settingsRoles } from "@/server/auth/access";

type Context = { params: Promise<{ entity: string }> };
export async function GET(request: Request, { params }: Context) {
  const { entity } = await params;
  return domainRead(request, (db, actor, query) => listDataEntities(db, actor, entity, query));
}
export async function POST(request: Request, { params }: Context) {
  const { entity } = await params;
  return domainWrite(request, entity === "lots" ? transactionWriters : settingsRoles,
    (db, ctx, body) => addDataEntity(db, ctx, entity, body), { status: 201 });
}
