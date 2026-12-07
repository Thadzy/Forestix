import { domainRead, domainWrite } from "@/server/api/domain";
import { createLot, listLots } from "@/server/transactions/service";
import { transactionWriters } from "@/server/domain/context";

export async function GET(request: Request) {
  return domainRead(request, async (db, actor, query) => listLots(db, actor, query));
}

export async function POST(request: Request) {
  return domainWrite(request, transactionWriters, (db, ctx, input) => createLot(db, ctx, input), { status: 201 });
}
