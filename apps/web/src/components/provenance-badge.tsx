import { Database, FlaskConical, Import, Tag } from "lucide-react";

const provenance = {
  FORESTIX_TRAIN: { Icon: Database, label: "Forestix train" },
  SYNTHETIC: { Icon: Tag, label: "จำลอง" },
  MOCK: { Icon: FlaskConical, label: "Mock model" },
  USER: { Icon: Import, label: "นำเข้าโดยผู้ใช้" },
};

export function ProvenanceBadge({ value }: { value: keyof typeof provenance }) {
  const { Icon, label } = provenance[value];
  return <span className="provenance" title={value}><Icon aria-hidden="true" />{label}</span>;
}
