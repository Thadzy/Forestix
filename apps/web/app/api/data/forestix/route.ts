import { domainWrite } from "@/server/api/domain";
import { settingsRoles } from "@/server/auth/access";
import { importForestix } from "@/server/forestix/import";

export async function POST(request: Request) {
  return domainWrite(request, settingsRoles, (db, ctx, body) => importForestix(db, ctx, body as FormData),
    { upload: true, multipart: true });
}
