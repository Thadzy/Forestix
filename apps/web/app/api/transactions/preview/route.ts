import { domainWrite } from "@/server/api/domain";
import { previewTransaction } from "@/server/transactions/service";
import { transactionWriters } from "@/server/domain/context";

export async function POST(request: Request) {
  return domainWrite(request, transactionWriters, (db, ctx, input) => previewTransaction(db, ctx.actor, input));
}
