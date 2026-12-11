import { CircleCheck, CircleDashed, OctagonAlert, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { statusFor, type StatusKind, percent } from "@/shared/monitoring";

const toneIcons = { green: CircleCheck, amber: TriangleAlert, red: OctagonAlert, insufficient: CircleDashed };

export function StatusChip({ kind, value, prefix, tooltip }: { kind: StatusKind; value?: string | null; prefix?: string; tooltip?: string | null }) {
  const [label, tone] = statusFor(kind, value);
  const Icon = toneIcons[tone];
  const code = value ?? "NO_RESULT";
  return <span title={tooltip ? `${tooltip} · ${code}` : code} tabIndex={tooltip ? 0 : undefined}
    aria-label={tooltip ? `${label} · ${tooltip}` : undefined} className="status-chip" data-tone={tone}><Icon aria-hidden="true" />{prefix && <span className="chip-prefix">{prefix}</span>}{label}</span>;
}

export function PageHeading({ title, description, children }: { title: React.ReactNode; description?: React.ReactNode; children?: React.ReactNode }) {
  return <header className="page-heading work-heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children && <div className="work-actions">{children}</div>}</header>;
}

export function SectionHeader({ title, children }: { title: React.ReactNode; children?: React.ReactNode }) {
  return <header className="section-heading"><h2>{title}</h2>{children}</header>;
}

export function KeyValues({ rows }: { rows: readonly (readonly [React.ReactNode, React.ReactNode])[] }) {
  return <dl className="key-values">{rows.map(([label, value], i) => <div key={i}><dt>{label}</dt><dd>{value ?? "–"}</dd></div>)}</dl>;
}

export function KpiStrip({ items }: { items: { label: string; value: string; unit: string; href: string; kind?: StatusKind; status?: string; emphasis?: boolean }[] }) {
  return <div className="kpi-strip">{items.map((item) => <Link key={item.label} href={item.href} className={item.emphasis ? "kpi-cell kpi-key" : "kpi-cell"}>
    {item.kind ? <StatusChip kind={item.kind} value={item.status} /> : <span className="kpi-label">{item.label}</span>}
    <strong className="kpi-number">{item.value}</strong><span className="muted">{item.unit}</span>
  </Link>)}</div>;
}

export function QuotaBar({ value, compact = false }: { value?: number | null; compact?: boolean }) {
  if (value == null) return <span className="muted">{compact ? "–" : "ยังไม่มีโควตาอนุมัติ"}</span>;
  const tone = value > 100 ? "red" : value >= 90 ? "amber" : "green";
  return <div className={compact ? "quota-meter compact" : "quota-meter"} data-tone={tone}>
    <div className="quota-track" aria-hidden="true"><span style={{ width: Math.min(100, Math.max(0, value)) + "%" }} />{!compact && <i />}</div>
    <span className="mono">{percent(value)}</span>
    {!compact && <small>เกณฑ์ 90% / 100%</small>}
  </div>;
}
