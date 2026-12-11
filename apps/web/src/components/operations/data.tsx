"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, FileUp, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, json, message, UiError } from "@/components/monitoring/api";
import { KeyValues, PageHeading } from "@/components/monitoring/ui";
import { ProvenanceBadge } from "@/components/provenance-badge";
import { dateOnly } from "@/shared/dates";
import { districtLabel, quantity, url } from "@/shared/monitoring";
import { dataTabs, optionsOf, supplierTypes, txnTypes, type DataTab, type Option } from "@/shared/operations";
import type { DataRecord } from "@/server/domain/data-management";
import type { TransactionOptions } from "@/server/transactions/ops-options";
import { ImportTemplate, ImportWizard } from "./import-wizard";
import { TransactionForm } from "./transaction-form";
import { Notice, OpsDialog, OpsTable, Pager, SelectField } from "./ui";

type Tab = Exclude<DataTab, "imports">;
type Fields = { key: string; label: string; type?: string; choices?: Option[]; required?: boolean };
type FormOptions = { options: TransactionOptions; farmers: Option[] };
const columns: Record<DataTab, [string, string, string?, string?]> = {
  farmers: ["รหัสเกษตรกร", "ชื่อ", "ผู้รับซื้อ"], plots: ["Plot ID", "อำเภอ", "เกษตรกร", "พื้นที่ (ไร่)"],
  suppliers: ["รหัสผู้ค้า", "ชื่อ", "ประเภท"], vehicles: ["รหัสรถ", "ทะเบียน", "ผู้ดูแล"],
  seasons: ["รหัสฤดูกาล", "ชื่อ", "วันเริ่ม", "วันสิ้นสุด"], transactions: ["Txn ID", "ประเภท", "ผู้ค้า", "น้ำหนัก (kg)"],
  lots: ["ล็อต", "ผู้ถือสต็อก", "ฤดูกาล"], intakes: ["Txn ID", "โรงงาน", "ล็อต", "น้ำหนัก (kg)"],
  imports: ["ไฟล์", "ประเภท", "สถานะ / วันที่", "ผลนำเข้า"],
};

function entityFields(tab: Tab, { options, farmers }: FormOptions): Fields[] {
  const code = { key: "code", label: "รหัส", required: true };
  const name = { key: "name", label: "ชื่อ", required: true };
  const suppliers = options.suppliers.filter((r) => r.visible).map(({ id, code, name }) => ({ value: id, label: code + " · " + name }));
  const supplier = { key: "supplierId", label: "ผู้ค้า", choices: suppliers };
  const season = { key: "seasonId", label: "ฤดูกาล", choices: options.seasons.map((r) => ({ value: r.id, label: r.name })) };
  switch (tab) {
    case "farmers": return [code, name, supplier, { key: "phone", label: "โทรศัพท์", type: "tel" }];
    case "suppliers": return [code, name, { key: "type", label: "ประเภท", choices: optionsOf(supplierTypes), required: true },
      { ...supplier, key: "parentSupplierId", label: "ผู้ค้าต้นสังกัด" }];
    case "vehicles": return [code, { key: "registration", label: "ทะเบียนรถ", required: true }, { ...supplier, required: true }];
    case "seasons": return [code, name, { key: "startsOn", label: "วันเริ่ม", type: "date", required: true },
      { key: "endsOn", label: "วันสิ้นสุด", type: "date", required: true }];
    case "lots": return [code, { ...supplier, key: "holderId", label: "ผู้ถือสต็อก",
      choices: suppliers.filter((s) => options.suppliers.some((r) => r.id === s.value && r.own)), required: true }, { ...season, required: true }];
    case "plots": return [{ ...name, label: "ชื่อแปลง", required: false }, { key: "district", label: "อำเภอ", required: true },
      { key: "farmerId", label: "เกษตรกร", choices: farmers, required: true }, season,
      { key: "reason", label: "เหตุผลที่ลงทะเบียน", required: true }, { key: "geometry", label: "ขอบเขต GeoJSON (Polygon / MultiPolygon)", required: true }];
    default: return [];
  }
}

function EntityForm({ tab, options, farmers, season, onClose, onSaved }: FormOptions & {
  tab: Tab; season?: string; onClose: () => void; onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fields = entityFields(tab, { options, farmers });
  return <OpsDialog open onClose={busy ? () => undefined : onClose} title={"เพิ่ม" + dataTabs[tab]}>
    <form className="ops-stack" onSubmit={async (event) => {
      event.preventDefault();
      if (busy) return;
      const form = new FormData(event.currentTarget);
      const values: Record<string, unknown> = Object.fromEntries([...form].map(([k, v]) => [k, String(v).trim()]).filter(([, v]) => v));
      setBusy(true); setError("");
      try {
        if (tab === "plots") {
          try { values.geometry = JSON.parse(String(values.geometry)); } catch { throw new UiError("ขอบเขต GeoJSON ไม่ถูกต้อง"); }
        }
        const path = tab === "plots" ? "/api/plots" : "/api/data/" + tab;
        await api(path, json("POST", values));
        onSaved();
      } catch (err) { setError(message(err)); }
      finally { setBusy(false); }
    }}>
      <div className="ops-form-grid">{fields.map((field) => field.choices
        ? <SelectField key={field.key} name={field.key} label={field.label} choices={field.choices} blank="เลือก"
          required={field.required} defaultValue={field.key === "seasonId" ? options.seasons.find((r) => r.code === season)?.id ?? "" : ""} />
        : field.key === "geometry" ? <label className="ops-field col-span-full" key={field.key}>{field.label}
          <textarea className="field h-auto min-h-24 mono" name={field.key} required placeholder='{"type":"Polygon","coordinates":[...]}' /></label>
          : <label className="ops-field" key={field.key}>{field.label}
            <input className="field" type={field.type ?? "text"} name={field.key} required={field.required} maxLength={field.key === "reason" ? 1000 : 150} /></label>)}</div>
      {tab === "plots" && <a className="work-link" href={url("/map", { season })}>เปิดแผนที่เพื่อวาดขอบแปลง</a>}
      {error && <Notice warning>{error}</Notice>}
      <div className="ops-footer"><Button variant="outline" type="button" onClick={onClose} disabled={busy}>ปิด</Button>
        <Button type="submit" disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึก"}</Button></div>
    </form>
  </OpsDialog>;
}

export function DataManagement({ tab, result, season, q, options, farmers, canWrite, canForestix, selected, missing }: FormOptions & {
  tab: DataTab; result: { items: DataRecord[]; limit: number; offset: number; total: number }; season?: string; q?: string;
  canWrite: boolean; canForestix: boolean; selected?: DataRecord; missing: boolean;
}) {
  const router = useRouter();
  const link = (patch: Record<string, string | number | undefined> = {}) => url("/data", { tab, season, q, ...patch });
  const [dialog, setDialog] = useState<"add" | "import" | "forestix">();
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const [main, label, detail, extra] = columns[tab];
  const describe = (r: DataRecord) => tab === "plots" ? districtLabel(r.label)
    : tab === "transactions" ? txnTypes[r.label as keyof typeof txnTypes] : r.label;
  const secondary = (r: DataRecord) => {
    if (tab === "suppliers" && r.detail) return supplierTypes[r.detail as keyof typeof supplierTypes];
    if (tab === "seasons") return dateOnly(r.detail);
    if (tab === "imports" && r.detail) {
      const [state, date] = r.detail.split(" · ");
      return `${state} · ${dateOnly(date)}`;
    }
    return r.detail ?? "—";
  };
  const additional = (r: DataRecord) => tab === "seasons" ? dateOnly(r.extra)
    : ["plots", "transactions", "intakes"].includes(tab) ? quantity(r.extra) : r.extra ?? "—";
  function recordUrl(r: DataRecord) {
    if (tab === "plots") return url("/plots/" + r.id, { season });
    if (tab === "lots") return url("/purchasing", { tab: "trace", season, lot: r.id });
    if (tab === "transactions" || tab === "intakes") return url("/purchasing", { tab: "transactions", season, txn: r.hrefId ?? r.id });
    return link({ id: r.id, offset: result.offset });
  }
  return <div className="work-page data-page">
    <PageHeading title="จัดการข้อมูล">
      {canForestix && <Button variant="outline" onClick={() => setDialog("forestix")}>นำเข้าผล Forestix</Button>}
    </PageHeading>
    <nav className="review-tabs" aria-label="ชุดข้อมูล">{Object.entries(dataTabs).map(([key, title]) =>
      <a key={key} href={url("/data", { tab: key, season })} aria-current={key === tab ? "page" : undefined}>{title}</a>)}</nav>
    <div className="ops-stack">
      <div className="ops-filter">
        <form action="/data" className="ops-filter ops-search">
          <input type="hidden" name="season" value={season ?? ""} /><input type="hidden" name="tab" value={tab} />
          <label className="ops-field ops-search">ค้นหา{dataTabs[tab]}
            <input className="field" name="q" maxLength={150} defaultValue={q} placeholder="รหัสหรือชื่อ" /></label>
          <Button variant="outline" type="submit">ค้นหา</Button>
        </form>
        <div className="ops-actions">
          {tab !== "imports" && <>
            {canWrite && <><Button onClick={() => setDialog("add")}><Plus />เพิ่ม</Button>
              <Button variant="outline" onClick={() => setDialog("import")}><FileUp />นำเข้า</Button></>}
            <ImportTemplate kind={tab} />
          </>}
        </div>
      </div>
      {notice && <Notice>{notice}</Notice>}
      {missing && <Notice warning>ไม่พบข้อมูลที่เลือก</Notice>}
      <OpsTable label={dataTabs[tab]} manageColumns rows={result.items} rowHref={recordUrl} columns={[
        { key: "primary", label: main, cell: (r) => <a className="work-link mono ops-id" href={recordUrl(r)} title={r.code}>{r.code}</a> },
        { key: "label", label, priority: true, cell: describe },
        ...(detail ? [{ key: "detail", label: detail, priority: true, cell: secondary }] : []),
        ...(extra ? [{ key: "extra", label: extra, priority: true, cell: additional }] : []),
        { key: "provenance", label: "แหล่งข้อมูล", cell: (r) => <ProvenanceBadge value={r.provenance} /> },
        { key: "id", label: "ID สำหรับนำเข้า", cell: (r) => <Button variant="ghost" size="sm" title="คัดลอก ID" aria-label={"คัดลอก ID " + r.code}
          onClick={() => void navigator.clipboard.writeText(r.id).then(() => setNotice("คัดลอก ID แล้ว"), () => setNotice(r.id))}><Copy /></Button> },
      ]} />
    </div>
    <Pager {...result} href={(offset) => link({ offset })} />
    {selected && <OpsDialog open drawer title={selected.code} description={dataTabs[tab]} onClose={() => router.replace(link({ offset: result.offset }), { scroll: false })}>
      <div className="ops-stack">
        <KeyValues rows={[[label, describe(selected)], [detail ?? "รายละเอียด", secondary(selected)], ...(extra ? [[extra, additional(selected)] as const] : [])]} />
        <ProvenanceBadge value={selected.provenance} />
        <div className="ops-hash"><code>{selected.id}</code><Button variant="outline" aria-label="คัดลอก ID" onClick={() =>
          void navigator.clipboard.writeText(selected.id).then(() => setCopied(true), () => setCopied(false))}><Copy /></Button></div>
        {copied && <Notice>คัดลอก ID แล้ว</Notice>}
      </div>
    </OpsDialog>}
    {dialog === "add" && tab !== "imports" && (tab === "intakes" || tab === "transactions"
      ? <TransactionForm options={options} season={season} intakeOnly={tab === "intakes"} onClose={() => setDialog(undefined)}
        onCreated={(id) => window.location.assign(url("/purchasing", { tab: "transactions", season, txn: id }))} />
      : <EntityForm tab={tab} options={options} farmers={farmers} season={season}
        onClose={() => setDialog(undefined)} onSaved={() => { setDialog(undefined); setNotice("บันทึกข้อมูลแล้ว"); router.refresh(); }} />)}
    {(dialog === "import" && tab !== "imports" || dialog === "forestix") && <ImportWizard kind={dialog === "forestix" ? "forestix" : tab as Tab}
      onClose={() => setDialog(undefined)} onCommit={() => window.location.reload()} />}
  </div>;
}
