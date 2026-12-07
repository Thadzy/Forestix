import type { Metadata } from "next";
import { Transactions } from "@/components/operations/transactions";
import { pageUser } from "@/server/auth/request";
import { settingsRoles } from "@/server/auth/access";
import { database } from "@/server/db/client";
import { detectionRoles, transactionWriters } from "@/server/domain/context";
import { activeSeason } from "@/server/domain/season";
import { RequestError } from "@/server/http";
import { transactionOptions } from "@/server/transactions/ops-options";
import { listTransactions, transactionQuery } from "@/server/transactions/service";
import { opsParams, parseFields, uuid } from "@/server/domain/page-params";

export const metadata: Metadata = { title: "ธุรกรรม" };
export default async function TransactionPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [actor, search] = await Promise.all([pageUser(), searchParams.then(opsParams)]);
  const db = database();
  const season = await activeSeason(db, actor, search.season);
  const { from, to, ...parts } = parseFields(transactionQuery, search,
    ["q", "type", "status", "supplierId", "plotId", "lotId", "duplicate", "from", "to", "offset", "sort"]);
  const filters = { ...parts, from: from && to && from > to ? undefined : from, to };
  const id = uuid(search.txn);
  const [result, options, selected] = await Promise.all([
    listTransactions(db, actor, { ...filters, seasonId: season?.id, limit: 50 }),
    transactionOptions(db, actor),
    id ? listTransactions(db, actor, { id }).then((r) => r.items[0]).catch((error: unknown) => {
      if (error instanceof RequestError && error.status === 404) return undefined;
      throw error;
    }) : undefined,
  ]);
  return <Transactions result={result} filters={filters} season={season?.code} options={options} selected={selected}
    missing={!!search.txn && !selected} canWrite={actor.roles.some((r) => transactionWriters.some((role) => role === r))}
    canReview={actor.roles.some((r) => detectionRoles.some((role) => role === r))}
    canApprove={actor.roles.some((r) => settingsRoles.some((role) => role === r))} />;
}
