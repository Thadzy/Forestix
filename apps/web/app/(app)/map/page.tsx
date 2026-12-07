import { MonitorMap } from "@/components/monitoring/monitor-map";
import { analysisRoles, canReadForestixRef } from "@/server/auth/access";
import { pageUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { plotWriters } from "@/server/domain/context";
import { domainOptions } from "@/server/domain/options";
import { activeSeason } from "@/server/domain/season";
import { allRows, mapPlot, overlapLayer } from "@/server/plots/monitoring";
import { listPlots } from "@/server/plots/service";

export const metadata = { title: "แผนที่ติดตาม" };

export default async function MapPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [actor, search] = await Promise.all([pageUser(), searchParams]);
  const db = database();
  const season = await activeSeason(db, actor, search.season);
  const canEdit = actor.roles.some((role) => plotWriters.some((allowed) => allowed === role));
  const [rows, options] = await Promise.all([
    allRows((limit, offset) => listPlots(db, actor, { seasonId: season?.id, limit, offset })),
    canEdit ? domainOptions(db, actor, { limit: 500 }) : undefined,
  ]);
  const farms = options?.farmers ?? [];
  const farmers = actor.roles.includes("ADMIN") || actor.roles.includes("COMPLIANCE_OFFICER")
    ? farms : farms.filter((row) => row.supplierId && row.supplierId === actor.supplierId);
  const optionFields = ({ id, code, name }: { id: string; code: string; name: string }) => ({ id, code, name });
  const plots = rows.map(mapPlot);
  const query = new URLSearchParams(Object.entries(search).flatMap(([key, value]) => typeof value === "string" ? [[key, value]] : []));
  return <MonitorMap plots={plots} intersections={overlapLayer(plots)} initialQuery={query.toString()}
    farmers={farmers.map(optionFields)} seasons={(options?.seasons ?? []).map(optionFields)} seasonCode={season?.code}
    seasonId={season?.id} canSearchReference={canReadForestixRef(actor)} canEdit={canEdit} canAnalyze={actor.roles.some((role) => analysisRoles.some((allowed) => allowed === role))} />;
}
