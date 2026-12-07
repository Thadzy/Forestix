import { domainWrite } from "@/server/api/domain";
import { importTransactions } from "@/server/transactions/import";
import { transactionWriters } from "@/server/domain/context";

export async function POST(request: Request) {
  return domainWrite(request, transactionWriters, (db, ctx, input) => importTransactions(db, ctx, input), { upload: true });
}
