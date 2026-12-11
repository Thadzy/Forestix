import { SectionHeader } from "@/components/monitoring/ui";
import type { listLandDocuments } from "@/server/land-documents/service";
import { landDocumentStatusLabels, landDocumentTypeLabels } from "@/shared/land-documents";
import { dateTime } from "@/shared/monitoring";
import { ReviewLandDocument } from "./review-controls";

type DocumentRow = Awaited<ReturnType<typeof listLandDocuments>>[number];
const tone = { PENDING: "amber", VERIFIED: "green", REJECTED: "red" } as const;

export function LandDocumentsSection({ documents, showStaffFields = false, canReview = false }: {
  documents: DocumentRow[]; showStaffFields?: boolean; canReview?: boolean;
}) {
  return <section className="work-panel detail-block" id="land-documents">
    <SectionHeader title="เอกสารสิทธิ์" />
    {documents.length ? <div className="inline-table ops-table review-table"><table aria-label="เอกสารสิทธิ์">
      <thead><tr><th scope="col">เอกสาร</th><th scope="col">สถานะ</th>
        {showStaffFields && <th scope="col">ผู้อัปโหลด</th>}
        <th scope="col">ไฟล์</th>{canReview && <th scope="col">ผลตรวจ</th>}
      </tr></thead>
      <tbody>{documents.map((doc) => {
        const url = `/api/land-documents/${doc.id}`;
        return <tr key={doc.id}>
          <td data-primary className="wrap-anywhere">{landDocumentTypeLabels[doc.docType]}<br /><span className="mono">{doc.docNumber}</span></td>
          <td data-priority data-label="สถานะ"><span className="status-chip" data-tone={tone[doc.status]}>{landDocumentStatusLabels[doc.status]}</span>
            {showStaffFields && doc.reviewNote && <p className="muted wrap-anywhere">{doc.reviewNote}</p>}</td>
          {showStaffFields && <td data-priority data-label="ผู้อัปโหลด">{doc.createdByName}<br />
            {doc.createdAt && <time dateTime={doc.createdAt.toISOString()} className="mono">{dateTime(doc.createdAt)}</time>}</td>}
          <td data-priority data-label="ไฟล์"><div className="flex flex-wrap gap-x-3">
            <a className="work-link" href={url} target="_blank" rel="noopener noreferrer">ดูไฟล์</a>
            <a className="work-link" href={`${url}?download=1`}>ดาวน์โหลด</a>
          </div></td>
          {canReview && <td data-priority data-label="ผลตรวจ">{doc.status === "PENDING" && <ReviewLandDocument id={doc.id} number={doc.docNumber} />}</td>}
        </tr>;
      })}</tbody>
    </table></div> : <p className="muted">ยังไม่มีเอกสารสิทธิ์</p>}
  </section>;
}
