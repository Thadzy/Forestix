import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeading } from "@/components/monitoring/ui";
import { PrintButton } from "@/components/review/print-button";
import { pageUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { opsParams, optionalRecord } from "@/server/domain/page-params";
import { seasonSummary, summaryFields } from "@/server/reports/service";
import { dateTime, quantity, url } from "@/shared/monitoring";

export const metadata = { title: "สรุปฤดูกาล" };

export default async function SeasonPrintPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [actor, search] = await Promise.all([pageUser(), searchParams.then(opsParams)]);
  const report = await seasonSummary(database(), actor, search.season).catch(optionalRecord);
  if (!report) notFound();
  return <article className="work-page printable-report">
    <div className="work-actions report-print-controls">
      <Link className="work-link" href={url("/reports", { season: report.season.code })}>กลับไปรายงาน</Link>
      <PrintButton />
    </div>
    <PageHeading title="สรุปฤดูกาล" />
    <dl className="review-meta">
      <div><dt>องค์กร</dt><dd>{report.org}</dd></div>
      <div><dt>ฤดูกาล</dt><dd>{report.season.name}</dd></div>
      <div><dt>จัดทำเมื่อ</dt><dd><time className="mono">{dateTime(report.generatedAt)}</time></dd></div>
    </dl>
    <div className="inline-table"><table aria-label="สรุปฤดูกาล"><thead><tr><th scope="col">รายการ</th><th scope="col" className="numeric">จำนวน</th></tr></thead>
      <tbody>{Object.entries(report.values).map(([key, value]) => <tr key={key}>
        <th scope="row">{summaryFields[key as keyof typeof summaryFields]}</th><td className="mono numeric">{quantity(value)}</td>
      </tr>)}</tbody>
    </table></div>
    <footer className="muted">WoodSense · ข้อมูลสาธิต</footer>
  </article>;
}
