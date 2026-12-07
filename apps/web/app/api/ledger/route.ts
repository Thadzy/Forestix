import { domainRead, domainWrite } from "@/server/api/domain";
import { addLedgerEntry, listBalances } from "@/server/ledger/service";
import { refreshDetection } from "@/server/anomaly/service";
import { transactionWriters } from "@/server/domain/context";

export async function GET(request: Request) {
  return domainRead(request, async (db, actor, query) => listBalances(db, actor, query));
}

export async function POST(request: Request) {
  return domainWrite(request, transactionWriters, (db, ctx, input) => addLedgerEntry(db, ctx, input, refreshDetection), { status: 201 });
}
