import { ProvenanceBadge } from "./provenance-badge";

export function SyntheticContact({ phone }: { phone: string }) {
  return <span className="status-group"><code>{phone}</code><ProvenanceBadge value="SYNTHETIC" /></span>;
}
