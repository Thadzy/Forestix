import type { ReactNode } from "react";
import { EmptyState } from "@/components/empty-state";

export function ReviewTable({ label, columns, rows, empty = "ไม่พบรายการ", mobileColumns = columns.slice(1) }: {
  label: string; columns: string[]; rows: { id: string; cells: ReactNode[] }[]; empty?: string; mobileColumns?: string[];
}) {
  if (!rows.length) return <div className="work-panel"><EmptyState title={empty} /></div>;
  return <div className="work-panel ops-table-panel"><div className="inline-table ops-table review-table">
    <table aria-label={label}><thead><tr>{columns.map((column) => <th scope="col" key={column}>{column}</th>)}</tr></thead>
      <tbody>{rows.map(({ id, cells }) => <tr key={id}>{cells.map((cell, index) =>
        <td key={columns[index]} data-label={columns[index]} data-primary={index === 0 || undefined}
          data-priority={index > 0 && mobileColumns.includes(columns[index]) || undefined}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div></div>;
}
