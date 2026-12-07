import type { Metadata } from "next";
import "@xyflow/react/dist/style.css";
import { TraceView } from "@/components/operations/trace";
import { traceKinds } from "@/shared/operations";
import { pageUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { activeSeason } from "@/server/domain/season";
import { opsParams, optionalRecord, parseFields, uuid } from "@/server/domain/page-params";
import { traceGraph, traceQuery, traceSearch, traceSearchQuery } from "@/server/trace/service";

export const metadata: Metadata = { title: "Traceability" };

export default async function TracePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [actor, search] = await Promise.all([pageUser(), searchParams.then(opsParams)]);
  const db = database();
  const season = await activeSeason(db, actor, search.season);
  const filters = parseFields(traceSearchQuery, search, ["q", "offset", "kindFilter"]);
  const results = await traceSearch(db, actor, { ...filters, seasonId: season?.id, limit: 50 });
  const legacy = { lot: "LOT", txn: "TRANSACTION", plot: "PLOT", intake: "INTAKE" } as const;
  const alias = (Object.keys(legacy) as (keyof typeof legacy)[]).find((key) => search[key]);
  const kind = traceQuery.shape.kind.safeParse(search.kind ?? (alias ? legacy[alias] : undefined)).data;
  const id = uuid(search.id ?? (alias ? search[alias] : undefined));
  const initial = !id && !search.id && !alias && !filters.q && !filters.kindFilter ? results.items.find((r) => r.kind === "INTAKE") : undefined;
  const selectedId = id ?? initial?.id;
  const selectedKind = (kind ?? initial?.kind) as keyof typeof traceKinds | undefined;
  const direction = traceQuery.shape.direction.safeParse(search.direction).data;
  const graph = selectedId && selectedKind ? await traceGraph(db, actor, { kind: selectedKind, id: selectedId,
    seasonId: season?.id, direction }).catch(optionalRecord) : undefined;
  return <TraceView results={results} graph={graph} selectedId={selectedId} selectedKind={selectedKind}
    missing={!!(search.id || alias) && !graph} params={{ ...filters, kind, id, season: season?.code, direction, view: search.view === "tree" ? "tree" : undefined }} />;
}
