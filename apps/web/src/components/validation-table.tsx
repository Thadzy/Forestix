import type { latestValidationPair } from "@/server/validation/service";
import { EmptyState } from "./empty-state";

const percent = (value: number | null) => value === null ? "—" : `${(value * 100).toFixed(1)}%`;
const timestamp = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });

export function ValidationTable({ runs }: { runs: Awaited<ReturnType<typeof latestValidationPair>> }) {
  if (!runs.length) return <EmptyState title="ยังไม่มีผล Validation ทั้งสองชุด" body="รัน npm run validate เพื่อบันทึกผล" />;
  const { precision, recall } = runs[0].metrics.targets;
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-muted-foreground">เกณฑ์ Precision ≥ {percent(precision)} · Recall ≥ {percent(recall)}</p>
      {runs.map(({ id, dataset, rngSeed, createdAt, gitSha, metrics }) => (
        <section key={id} className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">{dataset} · {rngSeed}</h2>
          <p className="text-sm text-muted-foreground"><time dateTime={createdAt.toISOString()}>{timestamp.format(createdAt)}</time> · <code>{gitSha.slice(0, 12)}</code></p>
          <div className="overflow-x-auto rounded-md border border-border bg-surface">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{dataset} validation</caption>
              <thead><tr className="border-b border-border">{["ประเภท", "TP", "FP", "FN", "Precision", "Recall", "ผล"].map((label) => (
                <th key={label} scope="col" className="p-2 font-semibold">{label}</th>
              ))}</tr></thead>
              <tbody>{[{ type: "รวม (micro)", ...metrics.overall }, ...metrics.types].map((row) => (
                <tr key={row.type} className="border-b border-border last:border-b-0">
                  <th scope="row" className="p-2 font-normal wrap-anywhere">{row.type}</th>
                  <td className="p-2 tabular-nums">{row.tp}</td><td className="p-2 tabular-nums">{row.fp}</td>
                  <td className="p-2 tabular-nums">{row.fn}</td><td className="p-2 tabular-nums">{percent(row.precision)}</td>
                  <td className="p-2 tabular-nums">{percent(row.recall)}</td><td className="p-2 whitespace-nowrap">{row.pass ? "ผ่าน" : "ไม่ผ่าน"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
