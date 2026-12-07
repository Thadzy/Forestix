"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Download, FileUp, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, json, message } from "@/components/monitoring/api";
import { KeyValues, PageHeading, StatusChip } from "@/components/monitoring/ui";
import { ProvenanceBadge } from "@/components/provenance-badge";
import { dateTime, quantity, statuses, url } from "@/shared/monitoring";
import { optionsOf, txnTypes } from "@/shared/operations";
import type { listTransactions } from "@/server/transactions/service";
import type { TransactionOptions } from "@/server/transactions/ops-options";
import { ImportWizard } from "./import-wizard";
import { TransactionForm } from "./transaction-form";
import { Notice, OpsDialog, OpsTable, Pager, SelectField } from "./ui";

type Result = Awaited<ReturnType<typeof listTransactions>>;
type Row = Result["items"][number];
type Filters = Record<string, string | undefined>;
type Action = "CANCELLATION" | "RETURN" | "ADJUSTMENT" | "DISTINCT" | "DUPLICATE" | "APPROVE";
const actionLabels: Record<Action, string> = {
  CANCELLATION: "ยกเลิกธุรกรรม", RETURN: "คืนสินค้า", ADJUSTMENT: "ปรับยอด", DISTINCT: "ยืนยันว่าไม่ซ้ำ",
  DUPLICATE: "ทำเครื่องหมายซ้ำ", APPROVE: "อนุมัติปรับยอด",
};
const codeLabel = (code: string) => /^TXN-[a-f0-9-]{36}$/i.test(code) ? code.slice(0, 12) : code;

function TransactionDrawer({ row, season, canReview, canApprove, onClose, onChanged }: {
  row: Row; season?: string; canReview: boolean; canApprove: boolean; onClose: () => void; onChanged: () => void;
}) {
  const [action, setAction] = useState<Action>();
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const txnLink = (id: string) => url("/transactions", { season, txn: id });
  const plotLink = (id: string) => url("/plots/" + id, { season });
  const corrections = ["CANCELLATION", "RETURN", "ADJUSTMENT"] as const;
  return <OpsDialog open drawer onClose={busy ? () => undefined : onClose} title={<span className="mono">{row.code}</span>} description="รายละเอียดธุรกรรม">
    <div className="ops-stack">
      <div className="status-group"><StatusChip kind="txn" value={row.effectiveStatus} /><ProvenanceBadge value={row.provenance} /></div>
      <KeyValues rows={[
        ["ประเภท", txnTypes[row.type]], ["วันที่", <span key="date" className="mono">{dateTime(row.occurredAt)}</span>],
        ["ผู้ขาย / ผู้ส่ง", row.farmer?.name ?? (row.type === "TRANSFER" ? row.supplier?.name : row.counterparty?.name)],
        ["ผู้รับ", row.type === "TRANSFER" ? row.counterparty?.name : row.supplier?.name],
        ["แปลงต้นทาง", row.plot && <a className="work-link mono" href={plotLink(row.plot.id)}>{row.plot.code}</a>],
        ["ล็อต", row.lot && <a className="work-link mono" href={url("/trace", { lot: row.lot.id, season })}>{row.lot.code} →</a>],
        ["น้ำหนัก", quantity(row.weightKg) + " kg"], ["ความชื้น", row.moisturePct === null ? "—" : quantity(row.moisturePct) + "%"],
        ["Ext. Ref", row.externalRef], ["เลขที่เอกสาร", row.documentNumber], ["เหตุผล", row.reason],
        ["รายการต้นฉบับ", row.original && <a className="work-link mono" href={txnLink(row.original.id)}>{row.original.code ?? row.original.id}</a>],
      ]} />
      <section className="ops-drawer-section"><h3>Document hash</h3>
        <div className="ops-hash"><code className="mono">{row.documentHash}</code>
          <Button variant="outline" size="sm" title="คัดลอก hash" aria-label="คัดลอก hash" onClick={() => {
            void navigator.clipboard.writeText(row.documentHash).then(() => setCopied(true), () => setError("คัดลอก hash ไม่สำเร็จ"));
          }}><Copy /></Button>
        </div>{copied && <p className="muted" role="status">คัดลอกแล้ว</p>}
      </section>
      {(row.duplicate || row.duplicateDecision || row.duplicatePeers?.length) ? <section className="ops-drawer-section">
        <h3>ตรวจเอกสารซ้ำ</h3>
        {row.duplicateDecision ? <p>{actionLabels[row.duplicateDecision as Action]}</p> : <p>ลายนิ้วมือเอกสารตรงกัน</p>}
        <ul>{row.duplicatePeers?.map((peer) => <li key={peer.id}><a href={txnLink(peer.id)} className="work-link mono ops-id">{peer.code}</a></li>)}</ul>
        {canReview && row.canReviewDuplicate && <div className="ops-actions mt-2">
          {(["DISTINCT", "DUPLICATE"] as const).map((value) => <Button key={value} variant="outline" onClick={() => setAction(value)}>{actionLabels[value]}</Button>)}
        </div>}
      </section> : null}
      <section className="ops-drawer-section"><h3>ประวัติรายการที่เชื่อมโยง</h3>
        {row.history?.length ? <ul className="ops-stack">{row.history.map((entry) => <li key={entry.id}>
          <a className="work-link" href={txnLink(entry.id)}>{txnTypes[entry.type]} · {quantity(entry.weightKg)} kg</a>
          <div className="muted mono">{dateTime(entry.occurredAt)}</div><p>{entry.reason}</p>
          <StatusChip kind="txn" value={entry.status} />
        </li>)}</ul> : <p className="muted">ยังไม่มีรายการแก้ไข</p>}
      </section>
      <div className="ops-actions">
        {row.canCorrect && corrections.map((value) => <Button key={value} variant="outline" onClick={() => setAction(value)}>{actionLabels[value]}</Button>)}
        {canApprove && row.effectiveStatus === "PENDING_APPROVAL" && <Button onClick={() => setAction("APPROVE")}>{actionLabels.APPROVE}</Button>}
      </div>
      {error && <Notice warning>{error}</Notice>}
      {action && <section className="ops-drawer-section">
        <h3>{actionLabels[action]}</h3>
        <p className="muted">{corrections.some((val) => val === action)
          ? "ระบบจะเพิ่มรายการที่อ้างถึงธุรกรรมเดิม พร้อมเหตุผลในประวัติ"
          : "ระบบจะบันทึกผลและเหตุผลในประวัติ"}</p>
        <form className="ops-stack mt-2" key={action} onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const form = new FormData(e.currentTarget);
          const path = action === "APPROVE" ? "approve" : action === "DISTINCT" || action === "DUPLICATE" ? "duplicate" : "corrections";
          setBusy(true); setError("");
          try {
            await api("/api/transactions/" + row.id + "/" + path, json("POST", {
              reason: form.get("reason"), kind: path === "corrections" ? action : undefined,
              weightKg: form.has("weight") ? Number(form.get("weight")) : undefined,
              decision: path === "duplicate" ? action : undefined, acknowledgeWarnings: form.has("ack"),
            }));
            setAction(undefined);
            onChanged();
          } catch (err) { setError(message(err)); }
          finally { setBusy(false); }
        }}>
          {(action === "RETURN" || action === "ADJUSTMENT") && <label className="ops-field">{action === "RETURN" ? "น้ำหนักคืน (kg)" : "น้ำหนักที่ปรับ (+/− kg)"}
            <input className="field" name="weight" type="number" step="0.001" min={action === "RETURN" ? 0.001 : undefined} required /></label>}
          <label className="ops-field">เหตุผล<textarea className="field h-auto min-h-20" name="reason" required minLength={3} maxLength={1000} /></label>
          {(action === "DISTINCT" || action === "APPROVE" || action === "ADJUSTMENT") && <label className="ops-check"><input type="checkbox" name="ack" /> รับทราบหากยอดเกินเพดาน</label>}
          <div className="ops-actions"><Button type="button" variant="outline" disabled={busy} onClick={() => { setAction(undefined); setError(""); }}>กลับ</Button>
            <Button type="submit" disabled={busy} variant={action === "CANCELLATION" ? "destructive" : "default"}>
              {action === "DISTINCT" ? "ยืนยันผลตรวจ" : "ยืนยัน" + actionLabels[action]}
            </Button></div>
        </form>
      </section>}
    </div>
  </OpsDialog>;
}

export function Transactions({ result, selected, filters, season, options, canWrite, canReview, canApprove, missing }: {
  result: Result; selected?: Row; filters: Filters; season?: string; options: TransactionOptions;
  canWrite: boolean; canReview: boolean; canApprove: boolean; missing: boolean;
}) {
  const [dialog, setDialog] = useState<"create" | "import">();
  const router = useRouter();
  const link = (patch: Filters = {}) => url("/transactions", { ...filters, season, ...patch });
  const reset = () => link({ txn: undefined });
  const sort = (ascending: string, descending: string) => ({
    sort: link({ sort: filters.sort === ascending ? descending : ascending, offset: undefined }),
    sorted: filters.sort === ascending ? "ascending" as const : filters.sort === descending ? "descending" as const : undefined,
  });
  return <>
    <PageHeading title="ธุรกรรม" description="ดูยอดรับซื้อ โอน และรับเข้าโรงงาน พร้อมตรวจเอกสารและรายการซ้ำ">
      {canWrite && <>
        <Button onClick={() => setDialog("create")}><Plus />สร้างธุรกรรม</Button>
        <Button variant="outline" onClick={() => setDialog("import")}><FileUp />นำเข้า CSV</Button>
      </>}
      <Button asChild variant="outline"><a href={url("/api/transactions/export", { ...filters,
        txn: undefined, offset: undefined, seasonId: options.seasons.find((r) => r.code === season)?.id })}><Download />Export CSV</a></Button>
    </PageHeading>
    <form action="/transactions" className="ops-filter">
      {["plotId", "lotId", "sort"].map((key) => filters[key] && <input key={key} type="hidden" name={key} value={filters[key]} />)}
      <label className="ops-field ops-search">ค้นหาธุรกรรม<input className="field" name="q" defaultValue={filters.q} maxLength={150} placeholder="Txn ID, Ext. Ref, ผู้ค้า หรือแปลง" /></label>
      <SelectField label="ประเภท" name="type" choices={optionsOf(txnTypes)} blank="ทุกประเภท" defaultValue={filters.type ?? ""} />
      <SelectField label="สถานะ" name="status" choices={Object.entries(statuses.txn).map(([value, [label]]) => ({ value, label }))} blank="ทุกสถานะ" defaultValue={filters.status ?? ""} />
      <SelectField label="ผู้ค้า" name="supplierId" choices={options.suppliers.filter((r) => r.visible).map(({ id, name }) => ({ value: id, label: name }))} blank="ทุกผู้ค้า" defaultValue={filters.supplierId ?? ""} />
      <SelectField label="ฤดูกาล" name="season" choices={options.seasons.map((r) => ({ value: r.code, label: r.name }))} defaultValue={season} />
      <label className="ops-field">จากวันที่<input className="field" type="date" name="from" defaultValue={filters.from} /></label>
      <label className="ops-field">ถึงวันที่<input className="field" type="date" name="to" defaultValue={filters.to} /></label>
      <SelectField label="รายการซ้ำ" name="duplicate" choices={[{ value: "true", label: "อาจซ้ำ" }, { value: "false", label: "ไม่มีสัญญาณซ้ำ" }]} blank="ทั้งหมด" defaultValue={filters.duplicate ?? ""} />
      <Button type="submit" variant="outline">ใช้ตัวกรอง</Button>
      <a className="work-link" href={url("/transactions", { season })}>ล้างตัวกรอง</a>
    </form>
    {missing && <Notice warning>ไม่พบธุรกรรมที่เลือก</Notice>}
    <OpsTable label="รายการธุรกรรม" manageColumns rows={result.items} empty="ไม่พบธุรกรรมตามตัวกรอง"
      rowHref={(r) => link({ txn: r.id })} columns={[
      { key: "id", label: "Txn ID", ...sort("code", "codeDesc"), cell: (r) => <a title={r.code} className="work-link mono" href={link({ txn: r.id })}>{codeLabel(r.code)}</a> },
      { key: "when", label: "วันที่", ...sort("dateAsc", "date"), cell: (r) => <span className="mono">{dateTime(r.occurredAt)}</span> },
      { key: "type", label: "ประเภท", priority: true, cell: (r) => txnTypes[r.type] },
      { key: "party", label: "ผู้ขาย / ผู้รับ", cell: (r) => r.type === "TRANSFER" ? [r.supplier?.name, r.counterparty?.name].filter(Boolean).join(" → ")
        : [r.farmer?.name ?? r.counterparty?.name, r.supplier?.name].filter(Boolean).join(" → ") || "—" },
      { key: "plot", label: "แปลงต้นทาง", cell: (r) => r.plot ? <a className="work-link mono" href={url("/plots/" + r.plot.id, { season })}>{r.plot.code}</a> : "—" },
      { key: "lot", label: "ล็อต", cell: (r) => r.lot ? <a className="work-link mono" title={r.lot.code} href={url("/trace", { lot: r.lot.id, season })}>{r.lot.code.length > 18 ? r.lot.code.slice(0, 13) + "…" : r.lot.code}</a> : "—" },
      { key: "weight", label: "น้ำหนัก (kg)", priority: true, numeric: true, ...sort("weightAsc", "weight"), cell: (r) => quantity(r.weightKg) },
      { key: "moisture", label: "ความชื้น %", numeric: true, cell: (r) => quantity(r.moisturePct) },
      { key: "ref", label: "Ext. Ref", cell: (r) => <span className="mono">{r.externalRef ?? "—"}</span> },
      { key: "status", label: "สถานะ", priority: true, cell: (r) => <div className="status-group"><StatusChip kind="txn" value={r.effectiveStatus} />
        {r.duplicate && r.effectiveStatus === "ACTIVE" && <StatusChip kind="txn" value="SUSPECTED_DUPLICATE" />}</div> },
    ]} />
    <Pager {...result} href={(offset) => link({ offset: String(offset) })} />
    {selected && <TransactionDrawer key={selected.id} row={selected} season={options.seasons.find((r) => r.id === selected.seasonId)?.code ?? season}
      canReview={canReview} canApprove={canApprove} onClose={() => router.replace(reset(), { scroll: false })} onChanged={() => window.location.reload()} />}
    {dialog === "create" && <TransactionForm options={options} season={season} onClose={() => setDialog(undefined)} onCreated={(id) => {
      window.location.assign(link({ txn: id, offset: undefined }));
    }} />}
    {dialog === "import" && <ImportWizard kind="transactions" onClose={() => setDialog(undefined)} onCommit={() => window.location.reload()} />}
  </>;
}
