"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { ChevronLeft, ChevronRight, Columns3, Download, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/empty-state";
import type { Option } from "@/shared/operations";

const subscribeToHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

// Client-only actions should stay disabled until React can handle the click.
export function useActionReady() {
  return useSyncExternalStore(subscribeToHydration, clientReady, serverReady);
}

export type Column<T> = {
  key: string; label: string; cell: (row: T) => ReactNode; numeric?: boolean; priority?: boolean; sort?: string; sorted?: "ascending" | "descending";
};

export function OpsTable<T>({ rows, columns, label, empty, manageColumns = false, initialVisibility, rowHref }: {
  rows: T[]; columns: Column<T>[]; label: string; empty?: string; manageColumns?: boolean; initialVisibility?: Record<string, boolean>; rowHref?: (row: T) => string;
}) {
  const [columnVisibility, setColumnVisibility] = useState<Record<string, boolean>>(initialVisibility ?? {});
  const defs: ColumnDef<T>[] = columns.map((col) => ({
    id: col.key, header: () => col.label, cell: ({ row }) => col.cell(row.original),
  }));
  const table = useReactTable({ data: rows, columns: defs, getCoreRowModel: getCoreRowModel(),
    state: { columnVisibility }, onColumnVisibilityChange: setColumnVisibility });
  const meta = new Map(columns.map((col) => [col.key, col]));
  if (!rows.length) return <div className="work-panel"><EmptyState title={empty ?? "ไม่พบรายการ"} /></div>;
  return <div className="work-panel ops-table-panel">
    {manageColumns && <details className="ops-columns"><summary><Columns3 size={16} /> คอลัมน์</summary>
      <div>{table.getAllLeafColumns().slice(1).map((col) => <label key={col.id}>
        <input type="checkbox" checked={col.getIsVisible()} onChange={col.getToggleVisibilityHandler()} /> {meta.get(col.id)?.label}
      </label>)}</div>
    </details>}
    <div className="inline-table ops-table"><table aria-label={label}>
      <thead>{table.getHeaderGroups().map((group) => <tr key={group.id}>{group.headers.map((header) => {
        const column = meta.get(header.column.id)!;
        return <th key={header.id} scope="col" className={column.numeric ? "numeric" : undefined} aria-sort={column.sorted}>
          {column.sort ? <a className="ops-sort" href={column.sort}>{column.label} <span aria-hidden="true">{column.sorted === "ascending" ? "↑" : column.sorted === "descending" ? "↓" : "↕"}</span></a> : column.label}
        </th>;
      })}</tr>)}</thead>
      <tbody>{table.getRowModel().rows.map((row) => <tr key={row.id} data-clickable={!!rowHref || undefined}
        onClick={rowHref ? (event) => {
          if (!(event.target as Element).closest("a,button,input,label,select") && !window.getSelection()?.toString()) {
            window.location.assign(rowHref(row.original));
          }
        } : undefined}>{row.getVisibleCells().map((cell, index) => {
        const col = meta.get(cell.column.id)!;
        return <td key={cell.id} data-label={col.label} data-primary={index === 0 || undefined}
          data-priority={col.priority || undefined} className={col.numeric ? "numeric mono" : undefined}>
          {flexRender(cell.column.columnDef.cell, cell.getContext())}
        </td>;
      })}</tr>)}</tbody>
    </table></div>
  </div>;
}

export function Pager({ offset, limit, total, href }: { offset: number; limit: number; total: number; href: (offset: number) => string }) {
  return <nav className="ops-pager" aria-label="หน้าผลลัพธ์">
    <span className="muted mono">{total > offset ? offset + 1 : 0}–{Math.min(offset + limit, total)} / {total}</span>
    <Button variant="outline" size="sm" asChild={offset > 0} disabled={offset <= 0}>
      {offset > 0 ? <a href={href(Math.max(0, offset - limit))} aria-label="หน้าก่อนหน้า"><ChevronLeft /></a> : <ChevronLeft aria-hidden="true" />}
    </Button>
    <Button variant="outline" size="sm" asChild={offset + limit < total} disabled={offset + limit >= total}>
      {offset + limit < total ? <a href={href(offset + limit)} aria-label="หน้าถัดไป"><ChevronRight /></a> : <ChevronRight aria-hidden="true" />}
    </Button>
  </nav>;
}

export function OpsDialog({ open, onClose, title, description, children, drawer = false }: {
  open: boolean; onClose: () => void; title: ReactNode; description?: string; children: ReactNode; drawer?: boolean;
}) {
  return <Dialog open={open} onOpenChange={(value) => { if (!value) onClose(); }}>
    <DialogContent className={drawer ? "ops-drawer" : "ops-dialog"} {...(description ? {} : { "aria-describedby": undefined })}>
      <DialogTitle>{title}</DialogTitle>
      {description && <DialogDescription>{description}</DialogDescription>}
      {children}
    </DialogContent>
  </Dialog>;
}

export function SelectField({ label, name, choices, blank, value, defaultValue, required, onChange }: {
  label: string; name?: string; choices: Option[]; blank?: string; value?: string; defaultValue?: string; required?: boolean;
  onChange?: (value: string) => void;
}) {
  return <label className="ops-field">{label}
    <select className="field" aria-label={label} name={name} value={value} defaultValue={defaultValue} required={required} onChange={(e) => onChange?.(e.target.value)}>
      {blank !== undefined && <option value="">{blank}</option>}
      {choices.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
    </select>
  </label>;
}

export function Notice({ children, warning = false }: { children: ReactNode; warning?: boolean }) {
  return <div className={warning ? "work-warning ops-notice" : "ops-notice"} role={warning ? "alert" : "status"}>
    {warning && <TriangleAlert size={16} aria-hidden="true" />}<div>{children}</div>
  </div>;
}

export function DownloadText({ name, content, label, type = "text/csv;charset=utf-8" }: {
  name: string; content: string; label: string; type?: string;
}) {
  return <Button type="button" variant="outline" onClick={() => {
    const href = URL.createObjectURL(new Blob([type.startsWith("text/csv") ? "\uFEFF" : "", content], { type }));
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  }}><Download />{label}</Button>;
}
