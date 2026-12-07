import { EmptyState } from "./empty-state";
import { ProvenanceBadge } from "./provenance-badge";
import type { navigation } from "@/shared/navigation";

export function PlaceholderPage({ page, selected, selectionRequested }: {
  page: (typeof navigation)[number];
  selected?: { code: string; name: string; provenance: "FORESTIX_TRAIN" | "MOCK" | "SYNTHETIC" | "USER" } | null;
  selectionRequested?: boolean;
}) {
  return (
    <>
      <header className="page-heading">
        <h1>{page.label}</h1>
        <p>{page.body}</p>
      </header>
      {selected && (
        <section className="selected-record" aria-label="รายการที่เลือก">
          <code>{selected.code}</code><span>{selected.name}</span><ProvenanceBadge value={selected.provenance} />
        </section>
      )}
      <EmptyState title={selectionRequested && !selected ? "ไม่พบรายการที่เลือก" : "ส่วนนี้ยังไม่เปิดใช้งาน"} />
    </>
  );
}
