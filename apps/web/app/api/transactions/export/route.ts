import Papa from "papaparse";
import { NextResponse } from "next/server";
import { roleCodes } from "@/shared/domain";
import { requireRole } from "@/server/auth/access";
import { requestUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { apiError } from "@/server/http";
import { allRows } from "@/server/plots/monitoring";
import { listTransactions } from "@/server/transactions/service";

export async function GET(request: Request) {
  try {
    const actor = requireRole(await requestUser(), roleCodes);
    const query = Object.fromEntries(new URL(request.url).searchParams);
    delete query.id;
    const rows = await allRows((limit, offset) => listTransactions(database(), actor, { ...query, limit, offset }));
    const fields = ["Txn ID", "Date (UTC)", "Type", "Supplier", "Counterparty", "Plot ID", "Lot ID",
      "Weight (kg)", "Moisture (%)", "Ext. Ref", "Status", "Provenance"];
    const csv = Papa.unparse({ fields, data: rows.map((row) => [row.code, row.occurredAt.toISOString(), row.type, row.supplier?.name,
      row.counterparty?.name ?? row.farmer?.name, row.plot?.code, row.lot?.code, Number(row.weightKg),
      row.moisturePct === null ? null : Number(row.moisturePct), row.externalRef, row.effectiveStatus, row.provenance]) }, { escapeFormulae: true });
    return new NextResponse("\uFEFF" + csv, { headers: { "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="transactions.csv"', "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}
