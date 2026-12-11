import { KeyValues } from "@/components/monitoring/ui";
import { url } from "@/shared/monitoring";
import type { Entities, Evidence } from "@/server/anomaly/detectors";
import type { readCase } from "@/server/review/read";

type Row = Awaited<ReturnType<typeof readCase>>["row"];

export function EvidenceLinks({ row, season }: { row: Row; season?: string }) {
  const entities = row.relatedEntities as Entities;
  const links: Record<string, (id: string) => string> = {
    PLOT: (id) => url("/plots/" + id, { season }),
    TRANSACTION: (id) => url("/purchasing", { tab: "transactions", season, txn: id }),
    LOT: (id) => url("/purchasing", { tab: "trace", season, lot: id }),
    LEDGER: (entry) => url("/purchasing", { season, tab: "quota", view: "balance", level: "LOT", ledger: entities.lotIds?.[0], entry }),
    SVG: (id) => "/api/evidence/" + id,
    QUOTA: () => url("/purchasing", { tab: "quota", season, plotId: row.plotId }),
    FARMER: (id) => url("/data", { season, farmer: id }),
    VEHICLE: (id) => url("/data", { season, tab: "vehicles", id }),
    MODEL_RESULT: () => url("/plots/" + row.plotId, { season }),
    ANALYSIS_JOB: () => url("/plots/" + row.plotId, { season }),
  };
  const labels: Record<string, string> = {
    PLOT: "เปิดแปลงบนแผนที่", TRANSACTION: "เปิดธุรกรรม", LOT: "เปิดเส้นทางล็อต", LEDGER: "เปิดบัญชีสต็อก",
    SVG: "เปิดหลักฐาน Forestix SVG", QUOTA: "เปิดโควตาแปลง", FARMER: "เปิดข้อมูลเกษตรกร", VEHICLE: "เปิดข้อมูลรถขนส่ง",
    MODEL_RESULT: "เปิดผลโมเดล", ANALYSIS_JOB: "เปิดสถานะงานวิเคราะห์",
  };
  const evidence = Array.isArray(row.evidence) ? (row.evidence as Evidence[]).filter((item) =>
    item && typeof item.kind === "string" && typeof item.id === "string") : [];
  const related = Object.entries({
    PLOT: entities.plotIds, TRANSACTION: entities.transactionIds, LOT: entities.lotIds,
    FARMER: entities.farmerIds, VEHICLE: entities.vehicleIds, SUPPLIER: entities.supplierIds,
  });
  if (!evidence.length && !related.some(([, ids]) => ids?.length)) return null;
  return <>
    <section className="work-panel detail-block"><h3>หลักฐาน</h3>
      {evidence.length ? <ul className="ops-stack">{evidence.map((item, i) => <li key={item.kind + item.id + i}>
        {links[item.kind] ? <a className="work-link" href={links[item.kind](item.id)}>{labels[item.kind]}</a> : <span>{item.kind}</span>}
        <div className="mono muted ops-id">{item.id}</div>
        {item.details && <KeyValues rows={Object.entries(item.details).map(([key, value]) => [key, String(value)])} />}
      </li>)}</ul> : <p className="muted">ยังไม่มีหลักฐานแนบ</p>}
    </section>
    {related.some(([, ids]) => ids?.length) && <section className="work-panel detail-block"><h3>รายการที่เกี่ยวข้อง</h3>
      <div className="ops-entities">{related.flatMap(([kind, ids]) => (ids ?? []).map((id) =>
        <a key={kind + id} className="work-link"
          href={kind === "SUPPLIER" ? url("/data", { season, tab: "suppliers", id }) : links[kind](id)}>{labels[kind] ?? "เปิดผู้ประกอบการ"}</a>))}</div>
    </section>}
  </>;
}
