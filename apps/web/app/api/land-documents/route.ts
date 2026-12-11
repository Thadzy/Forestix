import { domainWrite } from "@/server/api/domain";
import { operatorRoles } from "@/server/auth/access";
import { uploadLandDocument } from "@/server/land-documents/service";
import { uploadLimit } from "@/shared/operations";

export function POST(request: Request) {
  return domainWrite(request, operatorRoles, uploadLandDocument,
    { status: 201, multipart: true, multipartLimit: uploadLimit + 16_384, upload: true });
}
