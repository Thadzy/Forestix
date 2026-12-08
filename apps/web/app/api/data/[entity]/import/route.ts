import { domainWrite } from "@/server/api/domain";
import { importDataEntity } from "@/server/domain/data-management";
import { transactionWriters } from "@/server/domain/context";
import { operatorRoles } from "@/server/auth/access";

export async function POST(request: Request, { params }: { params: Promise<{ entity: string }> }) {
  const { entity } = await params;
  return domainWrite(request, entity === "lots" || entity === "intakes" ? transactionWriters : operatorRoles,
    (db, ctx, body) => importDataEntity(db, ctx, entity, body), { upload: true });
}
