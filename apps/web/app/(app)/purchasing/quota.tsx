import { QuotaPageView } from "@/components/operations/quota";
import { database } from "@/server/db/client";
import { optionalRecord, parseFields, uuid } from "@/server/domain/page-params";
import { listQuotas, quotaQuery } from "@/server/quota/service";
import { balanceQuery, listBalances } from "@/server/ledger/service";
import { listAnomalies } from "@/server/anomaly/service";
import { allRows } from "@/server/plots/monitoring";

import type { SessionUser } from "@/server/auth/access";
import type { activeSeason } from "@/server/domain/season";

export async function QuotaTab({ actor, season, search }: {
  actor: SessionUser;
  season: Awaited<ReturnType<typeof activeSeason>>;
  search: Record<string, string | undefined>;
}) {
  const db = database();
  const scope = { seasonId: season?.id, limit: 50 };
  if (search.view === "balance") {
    const filters = parseFields(balanceQuery, search, ["q", "offset", "level"]);
    const id = uuid(search.ledger);
    const [balance, ledger, suppliers] = await Promise.all([
      listBalances(db, actor, { ...scope, ...filters }),
      id ? listBalances(db, actor, { ...scope, id, level: filters.level, timeline: "true" })
        .then((r) => r.items[0]).catch(optionalRecord) : undefined,
      allRows((limit, offset) => listBalances(db, actor, { ...scope, level: "SUPPLIER", limit, offset })),
    ]);
    return <QuotaPageView view={{ tab: "balance", balance, ledger, suppliers }} season={season?.code}
      filters={{ ...filters, view: "balance", ledger: id, entry: uuid(search.entry) }} missing={!!search.ledger && !ledger} />;
  }
  if (search.view === "alerts") {
    const offset = balanceQuery.shape.offset.safeParse(search.offset).data ?? 0;
    const rows = (await Promise.all((["YIELD_MISMATCH", "MASS_BALANCE_VIOLATION"] as const).map((type) =>
      allRows((limit, offset) => listAnomalies(db, actor, { ...scope, type, limit, offset })))))
      .flat().sort((a, b) => +b.detectedAt - +a.detectedAt);
    return <QuotaPageView view={{ tab: "alerts", alerts: { items: rows.slice(offset, offset + 50), total: rows.length, limit: 50, offset } }}
      season={season?.code} filters={{ view: "alerts", offset }} />;
  }
  const filters = parseFields(quotaQuery, search, ["filter", "eligibility", "q", "offset", "plotId"]);
  const quota = await listQuotas(db, actor, { ...scope, ...filters }).catch(optionalRecord);
  return <QuotaPageView view={{ tab: "quota", quota: quota ?? await listQuotas(db, actor, scope) }}
    season={season?.code} filters={filters} missing={!quota} />;
}
