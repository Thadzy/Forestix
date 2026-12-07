import { domainRead, domainWrite } from "@/server/api/domain";
import { createTransaction, listTransactions } from "@/server/transactions/service";
import { transactionWriters } from "@/server/domain/context";

export async function GET(request: Request) {
  return domainRead(request, async (db, actor, query) => listTransactions(db, actor, query));
}

export async function POST(request: Request) {
  return domainWrite(request, transactionWriters, (db, ctx, input) => createTransaction(db, ctx, input, true), { status: 201 });
}
