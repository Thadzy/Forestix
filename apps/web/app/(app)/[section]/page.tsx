import type { Metadata } from "next";
import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { z } from "zod";
import { EmptyState } from "@/components/empty-state";
import { StatusChip } from "@/components/monitoring/ui";
import { PlaceholderPage } from "@/components/placeholder-page";
import { ValidationTable } from "@/components/validation-table";
import { listAnomalies, openStatuses } from "@/server/anomaly/service";
import { settingsRoles } from "@/server/auth/access";
import { pageUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { activeSeason } from "@/server/domain/season";
import { allRows } from "@/server/plots/monitoring";
import { latestValidationPair, validationReaders } from "@/server/validation/service";
import { navigation } from "@/shared/navigation";
import { dateTime, url } from "@/shared/monitoring";

type Params = {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { section } = await params;
  return { title: navigation.find(({ slug }) => slug === section)?.label };
}

export default async function SectionPage({ params, searchParams }: Params) {
  const [user, { section }, search] = await Promise.all([pageUser(), params, searchParams]);
  const page = navigation.find(({ slug }) => slug === section);
  if (!page) notFound();
  if (section === "settings" && !user.roles.some((role) => settingsRoles.some((allowed) => allowed === role))) forbidden();
  const db = database();
  const heading = <header className="page-heading"><h1>{page.label}</h1><p>{page.body}</p></header>;
  if (section === "reports" && user.roles.some((role) => validationReaders.some((allowed) => allowed === role))) {
    return <>{heading}<ValidationTable runs={await latestValidationPair(db, user)} /></>;
  }
  const uuid = (value: unknown) => z.uuid().safeParse(value).data;
  if (section === "review") {
    const season = await activeSeason(db, user, search.season);
    const id = uuid(search.case);
    const queue = await allRows((limit, offset) => listAnomalies(db, user, {
      id, plotId: uuid(search.plotId), seasonId: id ? undefined : season?.id,
      type: !id ? "MODEL_REVIEW_REQUIRED" : undefined, limit, offset,
    })).catch((error) => {
      if (error instanceof Error && "status" in error && error.status === 404) notFound();
      throw error;
    });
    const open = new Set<string>(openStatuses);
    const rows = search.filter === "open" ? queue.filter((row) => open.has(row.status)) : queue;
    return (
      <>{heading}
        {id && <Link className="work-link mb-3 inline-block" href={url("/" + section, { season: season?.code })}>กลับไปรายการทั้งหมด</Link>}
        {rows.length ? <section className="work-panel">
          <ul className="linked-cases p-3" aria-label="รายการที่ต้องตรวจสอบ">
            {rows.map((item) => <li key={item.id}>
              <div><Link className="work-link mono" title={item.code} href={url("/" + section, { case: item.id, season: season?.code })}>{id ? item.code : item.code.slice(0, 13)}</Link>
                <span className="status-group"><StatusChip kind="risk" value={item.severity} /><StatusChip kind="case" value={item.status} /></span></div>
              <p>{item.explanationTh}</p>
              <small className="mono">{dateTime(item.detectedAt)}</small>
              {item.plotId && <Link className="work-link mono ml-2" href={url("/plots/" + item.plotId, { season: season?.code })}>{item.plotCode}</Link>}
              {id && search.investigation === item.investigationId && <p><small>รหัสการตรวจสอบ <code>{item.investigationId}</code></small></p>}
            </li>)}</ul></section> : <EmptyState title="ไม่พบรายการที่ต้องตรวจสอบ" />}
      </>
    );
  }
  return <PlaceholderPage page={page} />;
}
