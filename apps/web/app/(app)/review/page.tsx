import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeading, StatusChip } from "@/components/monitoring/ui";
import { SelectField } from "@/components/operations/ui";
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
import { url } from "@/shared/monitoring";
import { reviewAgeDays, reviewStatusLabels, riskColours } from "@/shared/review";

export const metadata = { title: "คิวตรวจสอบ" };

export default async function ReviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [actor, search] = await Promise.all([pageUser(), searchParams.then(opsParams)]);
  const previous = uuid(search.case);
  if (previous) redirect(url("/review/" + previous, { season: search.season }));
  const db = database();
  const season = await activeSeason(db, actor, search.season);
  const filters = parseFields(queueInput, search, ["type", "risk", "status", "assignee", "age", "offset", "plotId"]);
  const queue = await reviewQueue(db, actor, season?.id, filters);
  const href = (more: Record<string, string | number | undefined> = {}) => url("/review", { season: season?.code, ...filters, ...more });
  const tabs = [
    { label: "ทั้งหมด", current: !filters.assignee && filters.status !== "CLOSED", query: {} },
    { label: "ของฉัน", current: filters.assignee === "mine" && filters.status !== "CLOSED", query: { assignee: "mine" } },
    { label: "ยังไม่มอบหมาย", current: filters.assignee === "none" && filters.status !== "CLOSED", query: { assignee: "none" } },
    { label: "ปิดแล้ว", current: filters.status === "CLOSED", query: { status: "CLOSED" } },
  ];
  return <div className="work-page">
    <PageHeading title="คิวตรวจสอบ">{hasRole(actor, operatorRoles) &&
      <Button asChild variant="outline"><Link href="/api/review/feedback" download prefetch={false}>ดาวน์โหลดผลเทียบโมเดล CSV</Link></Button>}</PageHeading>
    <nav className="review-tabs" aria-label="กลุ่มเคส">{tabs.map((tab) =>
      <Link key={tab.label} aria-current={tab.current ? "page" : undefined}
        href={href({ assignee: undefined, status: undefined, offset: undefined, ...tab.query })}>{tab.label}</Link>)}</nav>
    <form className="work-toolbar review-filters" action="/review">
      {season && <input type="hidden" name="season" value={season.code} />}
      {filters.plotId && <input type="hidden" name="plotId" value={filters.plotId} />}
      <SelectField label="ประเภท" name="type" defaultValue={filters.type} blank="ทุกประเภท" choices={optionsOf(anomalyLabels)} />
      <SelectField label="สีความเสี่ยง" name="risk" defaultValue={filters.risk} blank="ทุกระดับ" choices={optionsOf(riskColours)} />
      <SelectField label="สถานะ" name="status" defaultValue={filters.status} blank="เคสเปิดทั้งหมด" choices={optionsOf(reviewStatusLabels)} />
      <SelectField label="ผู้รับผิดชอบ" name="assignee" defaultValue={filters.assignee} blank="ทุกคน" choices={[
        { value: "mine", label: "ของฉัน" }, { value: "none", label: "ยังไม่มอบหมาย" },
        ...queue.people.map(({ id, name }) => ({ value: id, label: name })),
      ]} />
      <SelectField label="อายุเคส" name="age" defaultValue={filters.age} blank="ทุกช่วง" choices={[
        { value: "recent", label: "น้อยกว่า " + reviewAgeDays + " วัน" }, { value: "older", label: reviewAgeDays + " วันขึ้นไป" },
      ]} />
      <Button type="submit">กรอง</Button>
      {filters.plotId && <Link className="work-link" href={href({ plotId: undefined, offset: undefined })}>ดูทุกแปลง</Link>}
    </form>
    <ReviewTable label="รายการเคส" columns={["เคส", "แปลง", "ประเภท", "ผลโมเดล", "ความเสี่ยง", "คะแนน", "อายุเคส", "ผู้รับผิดชอบ", "สถานะ"]}
      mobileColumns={["แปลง", "ประเภท", "ความเสี่ยง", "สถานะ"]}
      empty={filters.assignee === "mine" ? "ไม่มีเคสที่รอคุณตรวจ" : "ไม่พบเคสตามตัวกรอง"}
      rows={queue.items.map((row) => ({ id: row.id, cells: [
        <Link key="case" className="work-link mono" title={row.code} href={url("/review/" + row.id, { season: season?.code })}>{row.code.slice(0, 13)}</Link>,
        <code key="plot">{row.plotCode ?? "ไม่มีแปลง"}</code>,
        row.reasonCode === "SENTINEL_2_CHANGE" ? "Sentinel-2 พบการเปลี่ยนแปลง" : anomalyLabels[row.type],
        <StatusChip key="model" kind="model" value={row.modelStatus} />, <StatusChip key="risk" kind="risk" value={row.risk} />,
        row.score ?? "ไม่มีคะแนน", row.age + " วัน", row.assignee ?? "ยังไม่มอบหมาย",
        <StatusChip key="status" kind="case" value={row.status} />,
      ] }))} />
    <ReviewPager {...queue} href={(offset) => href({ offset })} />
  </div>;
}
