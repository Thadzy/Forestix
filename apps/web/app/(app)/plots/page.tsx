import { Map } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { PageHeading } from "@/components/monitoring/ui";
import { PlotsTable } from "@/components/monitoring/plots-table";
import { pageUser } from "@/server/auth/request";
import { analysisRoles } from "@/server/auth/access";
import { database } from "@/server/db/client";
import { activeSeason } from "@/server/domain/season";
import { procurement } from "@/server/domain/policy";
import { listPageSize, plotListParams, plotsList } from "@/server/plots/list-view";
import { url } from "@/shared/monitoring";

export const metadata = { title: "ตรวจสอบแปลง" };

export default async function PlotsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [actor, search] = await Promise.all([pageUser(), searchParams]);
  if (z.uuid().safeParse(search.plot).success) redirect(url("/plots/" + search.plot, { season: typeof search.season === "string" ? search.season : undefined }));
  const db = database();
  const season = await activeSeason(db, actor, search.season);
  const params = plotListParams(search);
  const [{ rows, districts }, policy] = await Promise.all([plotsList(db, actor, params, season?.id), procurement(db, actor)]);
  const pages = Math.max(1, Math.ceil(rows.length / listPageSize));
  const page = Math.min(pages, params.number);
  const state = { ...params.filters, season: season?.code, sort: params.sort, dir: params.descending ? "desc" : undefined };
  return <>
    <PageHeading title="ตรวจสอบแปลง" description="ค้นหาแปลงและเรียกดูผลโมเดล ผลตรวจของเจ้าหน้าที่ สิทธิ์รับซื้อ และ Risk">
      <Button asChild variant="outline"><Link href={url("/map", { season: season?.code })}><Map />เปิดแผนที่</Link></Button>
    </PageHeading>
    <PlotsTable key={JSON.stringify([page, state])} rows={rows.slice((page - 1) * listPageSize, page * listPageSize)} count={rows.length}
      page={page} pages={pages} districts={districts} params={state} seasonId={season?.id} cutoffDate={policy.cutoff_date}
      canAnalyze={actor.roles.some((role) => analysisRoles.some((allowed) => allowed === role))} />
  </>;
}
