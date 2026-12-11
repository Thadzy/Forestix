import { domainWrite } from "@/server/api/domain";
import { operatorRoles, requireUser } from "@/server/auth/access";
import { requestUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { apiError } from "@/server/http";
import { readLandDocumentFile, reviewLandDocument } from "@/server/land-documents/service";

type Route = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Route) {
  try {
    const actor = requireUser(await requestUser());
    const file = await readLandDocumentFile(database(), actor, (await params).id);
    const download = new URL(request.url).searchParams.get("download") === "1";
    const filename = encodeURIComponent(file.filename.toWellFormed())
      .replace(/['()*]/g, (character) => "%" + character.charCodeAt(0).toString(16).toUpperCase());
    return new Response(new Uint8Array(file.bytes), { headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${filename}`,
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "sandbox; default-src 'none'; frame-ancestors 'none'",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) { return apiError(error); }
}

export function PATCH(request: Request, { params }: Route) {
  return domainWrite(request, operatorRoles, async (db, ctx, input) => reviewLandDocument(db, ctx, (await params).id, input));
}
