import { domainWrite } from "@/server/api/domain";
import { operatorRoles } from "@/server/auth/access";
import { recordVisit } from "@/server/review/service";
import { uploadLimit } from "@/shared/operations";

const multipartOverhead = 32 * 1024;

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return domainWrite(request, operatorRoles, async (db, ctx, form) =>
    recordVisit(db, ctx, (await params).id, form as FormData),
  { status: 201, multipart: true, multipartLimit: uploadLimit + multipartOverhead });
}
