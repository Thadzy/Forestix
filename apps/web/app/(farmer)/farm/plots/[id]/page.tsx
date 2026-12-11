import { eligibilityReason } from "@/server/land-documents/eligibility";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { FarmMap } from "@/components/farm/map";
import { LandDocumentsSection } from "@/components/land-documents/section";
import { PageHeading, SectionHeader, StatusChip } from "@/components/monitoring/ui";
import { farmerPageUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { farmerPlot } from "@/server/farm/read";
import { listLandDocuments } from "@/server/land-documents/service";
import { plotCentroid } from "@/server/plots/monitoring";
import { quantity } from "@/shared/monitoring";

export const metadata = { title: "ข้อมูลแปลง" };

export default async function FarmPlotPage({ params }: { params: Promise<{ id: string }> }) {
  const [actor, { id }] = await Promise.all([farmerPageUser(), params]);
  if (!z.uuid().safeParse(id).success) notFound();
  const db = database();
  const plot = await farmerPlot(db, actor, id);
  if (!plot) notFound();
  const documents = await listLandDocuments(db, actor, id);
  const mapped = { ...plot, farmer: null, centroid: plotCentroid(plot.geometry) };
  return <>
    <Link href="/farm" className="work-link w-fit">กลับไปแปลงของฉัน</Link>
    <PageHeading title={<span className="mono">{plot.code}</span>} />
    <p>พื้นที่ {quantity(plot.areaRai)} ไร่</p>
    <div className="status-group">
      <StatusChip kind="model" value={plot.modelStatus} prefix="ผลโมเดล" />
      <StatusChip kind="risk" value={plot.riskLevel} />
      <StatusChip kind="eligibility" value={plot.procurementEligibility} prefix="สิทธิ์รับซื้อ" />
    </div>
    {eligibilityReason(plot) && <p className="muted">{eligibilityReason(plot)}</p>}
    <LandDocumentsSection documents={documents} />
    <section className="work-panel">
      <SectionHeader title="ขอบเขตแปลง" />
      <FarmMap plots={[mapped]} detail />
    </section>
  </>;
}
