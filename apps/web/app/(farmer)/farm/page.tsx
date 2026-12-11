import Link from "next/link";
import { FarmMap } from "@/components/farm/map";
import { PageHeading, SectionHeader } from "@/components/monitoring/ui";
import { farmerPageUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { farmerPlots } from "@/server/farm/read";
import { plotCentroid } from "@/server/plots/monitoring";
import { StatusChip } from "@/components/monitoring/ui";
import { eligibilityReason } from "@/server/land-documents/eligibility";
import { quantity } from "@/shared/monitoring";

export const metadata = { title: "แปลงของฉัน" };

export default async function FarmPage() {
  const rows = await farmerPlots(database(), await farmerPageUser());
  const mapped = rows.map((plot) => ({ ...plot, farmer: null, centroid: plotCentroid(plot.geometry) }));
  return <>
    <PageHeading title="แปลงของฉัน" />
    {!!rows.length && <section className="work-panel">
      <SectionHeader title="แผนที่แปลง" />
      <FarmMap plots={mapped} />
    </section>}
    <section className="work-panel">
      <SectionHeader title="รายการแปลง" />
      {rows.length ? <ul aria-label="รายการแปลง" className="divide-y divide-border px-4">
        {rows.map((plot) => <li key={plot.id} className="flex flex-wrap items-center justify-between gap-x-3 py-1">
          <Link className="work-link mono inline-flex min-h-10 items-center" href={`/farm/plots/${plot.id}`}>{plot.code}</Link>
          <span className="flex flex-wrap items-center gap-2">
            <StatusChip kind="eligibility" value={plot.procurementEligibility} />
            {eligibilityReason(plot) && <small className="muted">{eligibilityReason(plot)}</small>}
            <span>{quantity(plot.areaRai)} ไร่</span>
          </span>
        </li>)}
      </ul> : <p className="muted px-4 pb-4">ยังไม่มีแปลงในบัญชีนี้</p>}
    </section>
  </>;
}
