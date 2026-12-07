import { domainWrite } from "@/server/api/domain";
import { correctTransaction } from "@/server/transactions/service";
import { transactionWriters } from "@/server/domain/context";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return domainWrite(request, transactionWriters, (db, ctx, input) => correctTransaction(db, ctx, id, input), { status: 201 });
}
