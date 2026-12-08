"use client";

import { ArrowDown, ArrowDownUp, ArrowRight, ArrowUp, Columns3, Download, Filter, Map, ScanLine, Search } from "lucide-react";
import { createColumnHelper, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { ProvenanceBadge } from "@/components/provenance-badge";
import { dateTime, districtLabel, provenanceLabels, quantity, statuses, url } from "@/shared/monitoring";
import type { PlotListRow, PlotSort } from "@/server/plots/list-view";
import { api, json } from "./api";
import { BusyButton, Toast, type Notice } from "./feedback";
import { ReviewAction } from "./plot-actions";
import { QuotaBar, StatusChip } from "./ui";

type Params = Record<string, string | undefined>;
const column = createColumnHelper<PlotListRow>();
const numeric = new Set(["areaRai", "quota"]);
const lowPriority = new Set(["finalVerifiedStatus", "eligibility", "last", "provenance"]);
const mobile = new Set(["code", "farmer", "district", "areaRai", "modelStatus", "risk"]);
const labels: Record<string, string> = {
  code: "Plot ID", farmer: "เกษตรกร", district: "อำเภอ", areaRai: "พื้นที่ (ไร่)", modelStatus: "Model", finalVerifiedStatus: "Final",
  eligibility: "สิทธิ์รับซื้อ", risk: "Risk", quota: "ใช้โควตา", last: "วิเคราะห์ล่าสุด", provenance: "แหล่งข้อมูล",
};
const filterFields = [
  ["modelStatus", "Model", statuses.model], ["finalStatus", "Final", statuses.final],
  ["eligibility", "สิทธิ์รับซื้อ", statuses.eligibility], ["riskLevel", "Risk", statuses.risk],
] as const;

export function PlotsTable({ rows, count, page, pages, districts, params, canAnalyze, seasonId, cutoffDate }: {
  rows: PlotListRow[]; count: number; page: number; pages: number; districts: string[]; params: Params; canAnalyze: boolean;
  seasonId?: string; cutoffDate?: string;
}) {
  const router = useRouter();
  const [selection, setSelection] = useState<Record<string, boolean>>({});
  const [visibility, setVisibility] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const detail = (id: string) => url("/plots/" + id, { season: params.season });
  const columns = [
    column.display({ id: "select", header: ({ table }) => <input type="checkbox" aria-label="เลือกทุกแปลงในหน้านี้"
      checked={table.getIsAllRowsSelected()} ref={(node) => { if (node) node.indeterminate = table.getIsSomeRowsSelected(); }}
      onChange={table.getToggleAllRowsSelectedHandler()} />, cell: ({ row }) =>
      <label className="plot-select"><input type="checkbox" aria-label={"เลือก " + row.original.code}
        checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} /></label> }),
    column.accessor("code", { cell: ({ row, getValue }) => <Link href={detail(row.original.id)} className="work-link mono">{getValue()}</Link> }),
    column.accessor("farmer", { cell: ({ getValue }) => getValue() ?? "—" }),
    column.accessor("district", { cell: ({ getValue }) => districtLabel(getValue()) }),
    column.accessor("areaRai", { cell: ({ getValue }) => quantity(getValue()) }),
    column.accessor("modelStatus", { cell: ({ row, getValue }) => <span className="table-model"><StatusChip kind="model" value={getValue()} />
      {row.original.stale && <small title="ผลวิเคราะห์อาจไม่ตรง · ขอบแปลงถูกแก้หลังวิเคราะห์">ขอบแปลงเปลี่ยน</small>}</span> }),
    column.accessor("finalVerifiedStatus", { cell: ({ getValue }) => <StatusChip kind="final" value={getValue()} /> }),
    column.accessor("eligibility", { cell: ({ getValue }) => <StatusChip kind="eligibility" value={getValue()} /> }),
    column.accessor("risk", { cell: ({ getValue, row }) =>
      <div><StatusChip kind="risk" value={getValue()} tooltip={row.original.riskTooltip} />
        {row.original.riskTooltip && <small className="muted block">{row.original.riskTooltip}</small>}</div> }),
    column.accessor("quota", { cell: ({ getValue }) => <QuotaBar value={getValue()} compact /> }),
    column.accessor("last", { cell: ({ getValue }) => <time className="mono">{dateTime(getValue())}</time> }),
    column.accessor("provenance", { cell: ({ getValue }) => <ProvenanceBadge value={getValue()} /> }),
  ].filter((col) => canAnalyze || col.id !== "select");
  const table = useReactTable({ data: rows, columns, state: { rowSelection: selection, columnVisibility: visibility },
    onRowSelectionChange: setSelection, onColumnVisibilityChange: setVisibility,
    getRowId: (row) => row.id, getCoreRowModel: getCoreRowModel(), manualSorting: true, manualPagination: true });
  const ids = table.getSelectedRowModel().rows.map((row) => row.id);
  const filtered = Object.keys(params).some((key) => !["season", "sort", "dir", "page"].includes(key));
  return <>
    <form className="plot-filter-bar" action="/plots">
      {params.season && <input type="hidden" name="season" value={params.season} />}
      {params.sort && <input type="hidden" name="sort" value={params.sort} />}
      {params.dir && <input type="hidden" name="dir" value={params.dir} />}
      {params.farmerId && <input type="hidden" name="farmerId" value={params.farmerId} />}
      <div className="plot-filter-top">
        <label className="search-field"><Search aria-hidden="true" /><input className="field" aria-label="ค้นหาแปลง" name="q"
          placeholder="ค้นหา Plot ID / เกษตรกร" maxLength={150} defaultValue={params.q} /></label>
        <Button type="submit" variant="outline"><Search />ค้นหา</Button>
        <details className="plot-filters">
          <summary><Filter size={16} />ตัวกรอง</summary>
          <div className="plot-filter-grid">
            {filterFields.map(([key, label, items]) => <label key={key}>{label}
              <select name={key} className="field" defaultValue={params[key] ?? ""}>
                <option value="">ทั้งหมด</option>{Object.entries(items).filter(([code]) => code !== "CRITICAL").map(([code, [text]]) => <option key={code} value={code}>{text}</option>)}
              </select></label>)}
            <label>อำเภอ<select name="district" className="field" defaultValue={params.district ?? ""}><option value="">ทุกอำเภอ</option>
              {districts.map((code) => <option key={code} value={code}>{districtLabel(code)}</option>)}</select></label>
            <label>แหล่งข้อมูล<select name="provenance" className="field" defaultValue={params.provenance ?? ""}><option value="">ทั้งหมด</option>
              {Object.entries(provenanceLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label>
            <Button type="submit">ใช้ตัวกรอง</Button>
          </div>
        </details>
        {filtered && <Link className="work-link" href={url("/plots", { season: params.season })}>ล้างตัวกรอง</Link>}
        <div className="plot-table-tools">
          <details className="column-menu">
            <summary><Columns3 size={16} />คอลัมน์</summary>
            <div>{table.getAllLeafColumns().filter((col) => !["select", "code"].includes(col.id)).map((col) => <label key={col.id}>
              <input type="checkbox" checked={col.getIsVisible()} onChange={col.getToggleVisibilityHandler()} />{labels[col.id]}</label>)}</div>
          </details>
          <Button asChild variant="outline"><a href={url("/api/monitoring/export", { ...params, page: undefined, view: "plots" })} download><Download />ส่งออก CSV</a></Button>
        </div>
      </div>
    </form>
    <div className="table-summary"><p><strong className="mono">{quantity(count, 0)}</strong> แปลง</p>
      {canAnalyze && ids.length > 0 && <div className="work-actions"><small>เลือก {quantity(ids.length, 0)} แปลง</small>
        <BusyButton busy={busy} onClick={async () => {
          setBusy(true);
          const results = await Promise.allSettled(ids.map((plotId) => api("/api/jobs", json("POST", { plotId, cutoffDate }))));
          const done = results.filter((row) => row.status === "fulfilled").length;
          setNotice({ text: `ส่งวิเคราะห์ ${done} แปลง${done === ids.length ? "" : " · ส่งไม่สำเร็จ " + (ids.length - done) + " แปลง"}`, error: done !== ids.length });
          setBusy(false);
          router.refresh();
        }}><ScanLine />วิเคราะห์ใหม่</BusyButton>
        <ReviewAction ids={ids} seasonId={seasonId} label="ส่งเข้าคิวตรวจ" onComplete={() => setSelection({})} />
      </div>}
    </div>
    {rows.length ? <div className="data-table">
      <table><caption className="sr-only">ทะเบียนแปลงและสถานะ</caption>
        <thead>{table.getHeaderGroups().map((group) => <tr key={group.id}>{group.headers.map(({ column, id, getContext }) => {
          const key = column.id as PlotSort;
          const active = key === (params.sort ?? "code");
          const Icon = active ? params.dir === "desc" ? ArrowDown : ArrowUp : ArrowDownUp;
          return <th key={id} scope="col" className={numeric.has(key) ? "numeric" : undefined} data-priority={lowPriority.has(key) ? "low" : undefined}
            aria-sort={active ? params.dir === "desc" ? "descending" : "ascending" : undefined}>
            {column.id === "select" ? flexRender(column.columnDef.header, getContext()) :
              <Link href={url("/plots", { ...params, sort: key, dir: active && params.dir !== "desc" ? "desc" : undefined, page: undefined })}>{labels[key]} <Icon size={12} /></Link>}
          </th>;
        })}</tr>)}</thead>
        <tbody>{table.getRowModel().rows.map((row) => <tr key={row.id} data-selected={row.getIsSelected() || undefined} onClick={(event) => {
          if (!(event.target as HTMLElement).closest("a,input,button,label")) router.push(detail(row.id));
        }}>
          {row.getVisibleCells().map((cell) => <td key={cell.id} data-column={cell.column.id} data-mobile={mobile.has(cell.column.id) || cell.column.id === "select" || undefined}
            data-priority={lowPriority.has(cell.column.id) ? "low" : undefined} className={numeric.has(cell.column.id) ? "numeric" : undefined}>
            <span className="mobile-table-label">{labels[cell.column.id]}</span>{flexRender(cell.column.columnDef.cell, cell.getContext())}
            {cell.column.id === "code" && <Link className="mobile-row-link" aria-label={"เปิด " + row.original.code} href={detail(row.id)}><ArrowRight size={16} /></Link>}
          </td>)}</tr>)}</tbody>
      </table>
      <footer className="table-pager">
        <small>หน้า <span className="mono">{page}</span> จาก <span className="mono">{pages}</span></small>
        <div className="work-actions">
          {page > 1 && <Button asChild variant="outline"><Link href={url("/plots", { ...params, page: page - 1 })}>ก่อนหน้า</Link></Button>}
          {page < pages && <Button asChild variant="outline"><Link href={url("/plots", { ...params, page: page + 1 })}>ถัดไป <ArrowRight /></Link></Button>}
        </div>
      </footer>
    </div> : <EmptyState title={filtered ? "ไม่พบแปลงตามตัวกรอง" : "ยังไม่มีแปลงในบัญชีนี้"} action={<Button asChild variant="outline"><Link href={filtered ? url("/plots", { season: params.season }) : url("/map", { season: params.season })}><Map />{filtered ? "ล้างตัวกรอง" : "เปิดแผนที่"}</Link></Button>} />}
    <Toast notice={notice} close={() => setNotice(null)} />
  </>;
}
