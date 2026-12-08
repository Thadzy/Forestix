import { domainRead, domainWrite } from "@/server/api/domain";
import { addLedgerEntry, approveLedgerAdjustment, listBalances, pendingLedgerAdjustments } from "@/server/ledger/service";
import { refreshDetection } from "@/server/anomaly/service";
import { transactionWriters } from "@/server/domain/context";

export async function GET(request: Request) {
  return domainRead(request, (db, actor, query) => query.pending === "true"
    ? pendingLedgerAdjustments(db, actor, query) : listBalances(db, actor, query));
}

export async function PATCH(request: Request) {
  return domainWrite(request, transactionWriters, (db, ctx, input) => approveLedgerAdjustment(db, ctx, input, refreshDetection));
}

export async function POST(request: Request) {
  return domainWrite(request, transactionWriters, (db, ctx, input) => addLedgerEntry(db, ctx, input, refreshDetection), { status: 201 });
}
