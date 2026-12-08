import type { Metadata } from "next";
import { Anomalies } from "@/components/operations/anomalies";
import { anomalyQuery, listAnomalies } from "@/server/anomaly/service";
import { pageUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { detectionRoles } from "@/server/domain/context";
import { registry } from "@/server/domain/data";
import { activeSeason } from "@/server/domain/season";
import { opsParams, optionalRecord, parseFields, uuid } from "@/server/domain/page-params";
import { plotDistrictLabel } from "@/server/geo/pilot";
import { syntheticContactPhone } from "@/shared/monitoring";

export const metadata: Metadata = { title: "ศูนย์ Anomaly" };

export default async function AnomalyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [actor, search] = await Promise.all([pageUser(), searchParams.then(opsParams)]);
  const db = database();
  const current = await activeSeason(db, actor, search.season);
  const filters = parseFields(anomalyQuery, search, ["q", "type", "status", "severity", "district", "plotId", "offset"]);
  const id = uuid(search.case);
  const [data, selected, reg] = await Promise.all([
    listAnomalies(db, actor, { ...filters, seasonId: current?.id, limit: 50 }),
    id ? listAnomalies(db, actor, { id }).then((r) => r.items[0]).catch(optionalRecord) : undefined,
    registry(db, actor),
  ]);
  const districts = [...new Set(reg.plots.map(plotDistrictLabel))].sort();
  const farmer = selected?.plotId ? reg.plots.find(({ id }) => id === selected.plotId)?.farmer : undefined;
  const season = (selected?.seasonId ? reg.seasons.find((r) => r.id === selected.seasonId)?.code : current?.code) ?? current?.code;
  return <Anomalies data={data} selected={selected} plotPhone={syntheticContactPhone(farmer ?? undefined)} filters={filters} districts={districts}
    season={current?.code} selectedSeason={season} seasonId={current?.id} seasons={reg.seasons.map((r) => ({ value: r.code, label: r.name }))}
    actorId={actor.id} missing={!!search.case && !selected} canManage={actor.roles.some((r) => detectionRoles.some((role) => role === r))} />;
}
