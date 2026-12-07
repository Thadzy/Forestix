import { domainRead } from "@/server/api/domain";
import { listTransactions } from "@/server/transactions/service";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return domainRead(request, async (db, actor) => (await listTransactions(db, actor, { id })).items[0]);
}
