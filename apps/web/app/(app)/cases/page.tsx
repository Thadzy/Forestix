import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeading, StatusChip } from "@/components/monitoring/ui";
import { SelectField } from "@/components/operations/ui";
import { CaseDetection } from "@/components/review/anomaly-actions";
import { ReviewPager } from "@/components/review/pager";
import { ReviewTable } from "@/components/review/table";
import { Button } from "@/components/ui/button";
import { hasRole, operatorRoles } from "@/server/auth/access";
import { pageUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { activeSeason } from "@/server/domain/season";
import { opsParams, parseFields, uuid } from "@/server/domain/page-params";
import { queueInput, reviewQueue } from "@/server/review/read";
import { anomalyLabels, optionsOf } from "@/shared/operations";
import { statusFor, url } from "@/shared/monitoring";
import { caseSeverityLabels } from "@/shared/review";

export const metadata = { title: "เคสตรวจสอบ" };

export default async function CasesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [actor, raw] = await Promise.all([pageUser(), searchParams]);
  const search = opsParams(raw);
  const previous = uuid(search.case);
  if (previous) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(raw)) {
      if (key !== "case" && value !== undefined) for (const item of [value].flat()) query.append(key, item);
    }
    redirect("/cases/" + previous + (query.size ? "?" + query : ""));
  }
  const db = database();
  const season = await activeSeason(db, actor, search.season);
  const filters = parseFields(queueInput, search, ["status", "type", "severity", "plotId", "assignee", "offset", "q", "district", "risk", "age"]);
  const queue = await reviewQueue(db, actor, season?.id, filters);
  const href = (more: Record<string, string | number | undefined> = {}) => url("/cases", { season: season?.code, ...filters, ...more });
  const stages = { OPEN: "เคสเปิด", AWAITING_CONFIRMATION: "รอยืนยัน", CLOSED: "ปิดแล้ว" };
  const legacyStatus = filters.status && !(filters.status in stages) ? filters.status : undefined;
  return <div className="work-page cases-page">
    <PageHeading title="เคสตรวจสอบ">{hasRole(actor, operatorRoles) && <>
      <Button asChild variant="outline"><Link href="/api/review/feedback" download prefetch={false}>ดาวน์โหลดผลเทียบโมเดล</Link></Button>
      <CaseDetection seasonId={season?.id} />
    </>}</PageHeading>
    {search.case && <p role="status">ไม่พบเคสที่เลือก</p>}
    <form className="ops-filter case-filters" action="/cases" key={JSON.stringify([season?.code, filters])}>
      {season && <input type="hidden" name="season" value={season.code} />}
      {(["q", "district", "risk", "age"] as const).map((key) =>
        filters[key] && <input key={key} type="hidden" name={key} value={filters[key]} />)}
      <SelectField label="สถานะ" name="status" defaultValue={filters.status ?? "OPEN"}
        choices={[...optionsOf(stages), ...(legacyStatus ? [{ value: legacyStatus, label: statusFor("case", legacyStatus)[0] }] : [])]} />
      <SelectField label="ประเภท" name="type" defaultValue={filters.type} blank="ทุกประเภท" choices={optionsOf(anomalyLabels)} />
      <SelectField label="ความรุนแรง" name="severity" defaultValue={filters.severity} blank="ทุกระดับ" choices={optionsOf(caseSeverityLabels)} />
      <SelectField label="แปลง" name="plotId" defaultValue={filters.plotId} blank="ทุกแปลง"
        choices={queue.plots.map(({ id, code }) => ({ value: id, label: code }))} />
      <SelectField label="ผู้รับผิดชอบ" name="assignee" defaultValue={filters.assignee} blank="ทุกคน" choices={[
        { value: "mine", label: "ของฉัน" }, { value: "none", label: "ยังไม่มอบหมาย" },
        ...queue.people.map(({ id, name }) => ({ value: id, label: name })),
      ]} />
      <Button type="submit">กรอง</Button>
      {Object.entries(filters).some(([key, value]) => value && key !== "offset" && !(key === "status" && value === "OPEN")) && <Link className="work-link" href={url("/cases", { season: season?.code })}>ล้างตัวกรอง</Link>}
    </form>
    <ReviewTable label="รายการเคส" columns={["แปลง / เคส", "เหตุผล", "ความรุนแรง", "อายุเคส", "ผู้รับผิดชอบ", "สถานะ"]}
      mobileColumns={["เหตุผล", "ความรุนแรง", "อายุเคส", "สถานะ"]} empty="ไม่พบเคส"
      rows={queue.items.map((row) => ({ id: row.id, cells: [
        <Link key="case" className="work-link mono" title={row.code}
          href={url("/cases/" + row.id, { season: season?.code })}>{row.plotCode ?? "ไม่มีแปลง"}</Link>,
        <div key="reason"><strong>{row.reasonCode === "SENTINEL_2_CHANGE" ? "Sentinel-2 พบการเปลี่ยนแปลง" : anomalyLabels[row.type]}</strong>
          <p className="muted">{row.explanation}</p></div>,
        caseSeverityLabels[row.severity], row.age + " วัน", row.assignee ?? "ยังไม่มอบหมาย",
        <StatusChip key="status" kind="case" value={row.status} />,
      ] }))} />
    <ReviewPager {...queue} href={(offset) => href({ offset })} />
  </div>;
}
