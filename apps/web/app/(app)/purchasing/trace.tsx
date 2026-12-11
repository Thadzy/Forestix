import { TraceView } from "@/components/operations/trace";
import { traceKinds } from "@/shared/operations";
import { commerce, posted } from "@/server/domain/data";
import { traceBlend } from "@/server/trace/engine";
import { database } from "@/server/db/client";
import { optionalRecord, parseFields, uuid } from "@/server/domain/page-params";
import { traceGraph, traceQuery, traceSearch, traceSearchQuery } from "@/server/trace/service";

import type { SessionUser } from "@/server/auth/access";
import type { activeSeason } from "@/server/domain/season";

export async function TraceTab({ actor, season, search }: {
  actor: SessionUser;
  season: Awaited<ReturnType<typeof activeSeason>>;
  search: Record<string, string | undefined>;
}) {
  const db = database();
  const filters = parseFields(traceSearchQuery, search, ["q", "offset", "kindFilter"]);
  const results = await traceSearch(db, actor, { ...filters, seasonId: season?.id, limit: 50 });
  const legacy = { lot: "LOT", txn: "TRANSACTION", plot: "PLOT", intake: "INTAKE" } as const;
  const alias = (Object.keys(legacy) as (keyof typeof legacy)[]).find((key) => search[key]);
  const kind = traceQuery.shape.kind.safeParse(search.kind ?? (alias ? legacy[alias] : undefined)).data;
  const id = uuid(search.id ?? (alias ? search[alias] : undefined));
  let defaultLot: string | undefined;
  if (!id && !search.id && !alias && !filters.q && !filters.kindFilter) {
    const data = await commerce(db, actor, season?.id);
    const blend = traceBlend(data);
    const factoryLots = [...new Set(data.transactions.filter((row) => row.type === "INTAKE" && posted(row))
      .flatMap((row) => row.lotId ? [row.lotId] : []))];
    defaultLot = factoryLots.find((lotId) => [...(blend.received.get(lotId)?.keys() ?? [])].some(Boolean))
      ?? factoryLots[0] ?? data.lots.sort((a, b) => a.code.localeCompare(b.code))[0]?.id;
  }
  const selectedId = id ?? defaultLot;
  const selectedKind = (kind ?? (defaultLot ? "LOT" : undefined)) as keyof typeof traceKinds | undefined;
  const direction = traceQuery.shape.direction.safeParse(search.direction).data;
  const graph = selectedId && selectedKind ? await traceGraph(db, actor, { kind: selectedKind, id: selectedId,
    seasonId: season?.id, direction }).catch(optionalRecord) : undefined;
  return <TraceView results={results} graph={graph} selectedId={selectedId} selectedKind={selectedKind}
    missing={!!(search.id || alias) && !graph} params={{ ...filters, kind, id, season: season?.code, direction, view: search.view === "tree" ? "tree" : undefined }} />;
}
