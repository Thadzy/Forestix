import { Transactions } from "@/components/operations/transactions";
import { operatorRoles } from "@/server/auth/access";
import { database } from "@/server/db/client";
import { detectionRoles, transactionWriters } from "@/server/domain/context";
import { RequestError } from "@/server/http";
import { transactionOptions } from "@/server/transactions/ops-options";
import { listTransactions, transactionQuery } from "@/server/transactions/service";
import { parseFields, uuid } from "@/server/domain/page-params";

import type { SessionUser } from "@/server/auth/access";
import type { activeSeason } from "@/server/domain/season";

export async function TransactionsTab({ actor, season, search }: {
  actor: SessionUser;
  season: Awaited<ReturnType<typeof activeSeason>>;
  search: Record<string, string | undefined>;
}) {
  const db = database();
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
    canApprove={actor.roles.some((r) => operatorRoles.some((role) => role === r))} />;
}
