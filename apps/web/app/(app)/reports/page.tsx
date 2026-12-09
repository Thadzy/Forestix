import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { PageHeading, SectionHeader } from "@/components/monitoring/ui";
import { SelectField } from "@/components/operations/ui";
import { ReviewPager } from "@/components/review/pager";
import { ReviewTable } from "@/components/review/table";
import { Button } from "@/components/ui/button";
import { ValidationTable } from "@/components/validation-table";
import { hasRole } from "@/server/auth/access";
import { pageUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { opsParams, parseFields } from "@/server/domain/page-params";
import { activeSeason } from "@/server/domain/season";
import { auditOptions, auditQuery, auditTrail, summaryFields } from "@/server/reports/service";
import { people, reviewCaseCounts } from "@/server/review/read";
import { latestValidationPair, validationReaders } from "@/server/validation/service";
import { roleLabels } from "@/shared/domain";
import { dateTime, quantity, url } from "@/shared/monitoring";

export const metadata = { title: "รายงาน & Audit" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [actor, search] = await Promise.all([pageUser(), searchParams.then(opsParams)]);
  const db = database();
  const canSeeValidation = hasRole(actor, validationReaders);
  const tab = search.tab === "audit" || (search.tab === "validation" && canSeeValidation) ? search.tab : "summary";
  const filters = parseFields(auditQuery, search, ["actor", "action", "entity", "entityId", "from", "to", "offset"]);
  const [season, audit, options, actors, validation] = await Promise.all([
    activeSeason(db, actor, search.season),
    tab === "audit" ? auditTrail(db, actor, filters) : undefined,
    tab === "audit" ? auditOptions(db, actor) : [],
    tab === "audit" ? people(db, actor) : [],
    tab === "validation" ? latestValidationPair(db, actor) : [],
  ]);
  const href = (path: string, more: Record<string, string | number | undefined> = {}) => url(path, { season: season?.code, ...more });
  const cases = tab === "summary" && season ? await reviewCaseCounts(db, actor, season.id) : undefined;
  const choices = (key: "entity" | "action") => [...new Set(options.map((row) => row[key]))].sort()
    .map((value) => ({ label: value, value }));

  return <div className="work-page">
    <PageHeading title="รายงาน & Audit" />
    <nav className="review-tabs" aria-label="ส่วนของรายงาน">
      <Link href={href("/reports")} aria-current={tab === "summary" ? "page" : undefined}>รายงาน</Link>
      <Link href={href("/reports", { tab: "audit" })} aria-current={tab === "audit" ? "page" : undefined}>Audit trail</Link>
      {canSeeValidation && <Link href={href("/reports", { tab: "validation" })} aria-current={tab === "validation" ? "page" : undefined}>Validation</Link>}
    </nav>
    {tab === "summary" && <section className="work-panel detail-block">
      <SectionHeader title="สรุปฤดูกาล" />
      {season ? <>
        <p>{season.name}</p>
        {cases && <dl className="review-meta">
          <div><dt>{summaryFields.openCases}</dt><dd className="mono">{quantity(cases.openCases)}</dd></div>
          <div><dt>{summaryFields.openPlotCases}</dt><dd className="mono">{quantity(cases.openPlotCases)}</dd></div>
        </dl>}
        <div className="work-actions">
          <Link className="work-link" href={href("/review")}>ดูคิวตรวจสอบ</Link>
          <Button asChild><Link href={href("/reports/print")}>ดูก่อนพิมพ์</Link></Button>
          <Button asChild variant="outline"><a href={href("/api/reports/season")}>ดาวน์โหลด CSV</a></Button>
        </div>
      </> : <EmptyState title="ยังไม่มีฤดูกาล" />}
    </section>}
    {tab === "validation" && <ValidationTable runs={validation} />}
    {audit && <>
      <form className="work-toolbar review-filters" action="/reports">
        <input type="hidden" name="tab" value="audit" />
        {season && <input type="hidden" name="season" value={season.code} />}
        {filters.entityId && <input type="hidden" name="entityId" value={filters.entityId} />}
        <SelectField label="ผู้ทำรายการ" name="actor" blank="ทุกคน" defaultValue={filters.actor}
          choices={actors.map(({ id, name }) => ({ value: id, label: name }))} />
        <SelectField label="การทำรายการ" name="action" blank="ทุกการทำรายการ" defaultValue={filters.action} choices={choices("action")} />
        <SelectField label="ประเภทข้อมูล" name="entity" blank="ทุกประเภท" defaultValue={filters.entity} choices={choices("entity")} />
        <label className="ops-field">ตั้งแต่<input className="field" type="date" name="from" defaultValue={filters.from} /></label>
        <label className="ops-field">ถึง<input className="field" type="date" name="to" defaultValue={filters.to} /></label>
        <Button type="submit">กรอง</Button>
        <Button asChild variant="outline"><a href={url("/api/reports/audit", { ...filters, offset: undefined })}>ดาวน์โหลด Audit CSV</a></Button>
        {filters.entityId && <Link className="work-link" href={href("/reports", { tab: "audit" })}>ดู Audit ทั้งหมด</Link>}
      </form>
      <ReviewTable label="Audit trail" columns={["เวลา", "ผู้ทำรายการ", "บทบาท", "การทำรายการ", "ประเภทข้อมูล", "รายละเอียด"]}
        empty="ไม่พบรายการ Audit ตามตัวกรอง" rows={audit.items.map((row) => ({ id: row.id, cells: [
          <time key="at" className="mono">{dateTime(row.at)}</time>, row.actor ?? "ระบบ", row.roles.map((role) => roleLabels[role]).join(" · "),
          <code key="action">{row.action}</code>, <span key="entity">{row.entity} <code title={row.entityId}>{row.entityId.slice(0, 8)}</code></span>,
          <details key="detail" className="review-audit-data"><summary>ดูรายการเปลี่ยนแปลง</summary>
            <pre>{JSON.stringify({ ก่อน: row.before, หลัง: row.after }, null, 2)}</pre>
          </details>,
        ] }))} />
      <ReviewPager {...audit} href={(offset) => href("/reports", { tab: "audit", ...filters, offset })} />
    </>}
  </div>;
}
