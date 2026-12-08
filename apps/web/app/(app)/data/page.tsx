import type { Metadata } from "next";
import { z } from "zod";
import { DataManagement } from "@/components/operations/data";
import { dataTabs, type DataTab } from "@/shared/operations";
import { operatorRoles } from "@/server/auth/access";
import { pageUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { pageQuery, plotWriters, transactionWriters } from "@/server/domain/context";
import { listDataEntities } from "@/server/domain/data-management";
import { domainOptions } from "@/server/domain/options";
import { opsParams, optionalRecord, parseFields, uuid } from "@/server/domain/page-params";
import { activeSeason } from "@/server/domain/season";
import { transactionOptions } from "@/server/transactions/ops-options";

export const metadata: Metadata = { title: "จัดการข้อมูล" };

export default async function DataPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [actor, search] = await Promise.all([pageUser(), searchParams.then(opsParams)]);
  const db = database();
  const season = await activeSeason(db, actor, search.season);
  const tab = (Object.hasOwn(dataTabs, search.tab ?? "") ? search.tab : "farmers") as DataTab;
  const query = parseFields(pageQuery, search, ["q", "offset"]);
  const id = uuid(search.id ?? search.farmer);
  const roles = tab === "plots" ? plotWriters : tab === "intakes" || tab === "transactions" || tab === "lots" ? transactionWriters : operatorRoles;
  const canWrite = actor.roles.some((r) => roles.some((role) => role === r));
  const [result, options, farmerOptions, selected] = await Promise.all([
    listDataEntities(db, actor, tab, { ...query, seasonId: season?.id, limit: 50 }),
    transactionOptions(db, actor),
    tab === "plots" && canWrite ? domainOptions(db, actor, { limit: 500 }) : undefined,
    id ? listDataEntities(db, actor, tab, { id }).then((r) => r.items[0]).catch(optionalRecord) : undefined,
  ]);
  const txnOption = !["intakes", "transactions"].includes(tab) || options.suppliers.some((r) =>
    r.type === "FACTORY" ? r.intake : tab === "transactions" && (r.transfer || r.type === "COLLECTOR" && r.purchase));
  return <DataManagement tab={tab} result={result} season={season?.code} q={z.string().max(150).safeParse(query.q).data}
    options={options} farmers={farmerOptions?.farmers.map((row) => ({ value: row.id, label: row.code + " · " + row.name })) ?? []}
    selected={selected} missing={!!(search.id || search.farmer) && !selected}
    canWrite={tab !== "imports" && canWrite && txnOption}
    canForestix={actor.roles.some((r) => operatorRoles.some((role) => role === r))} />;
}
