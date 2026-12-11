import { requireStaff } from "@/server/auth/access";
import { requestUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { apiError } from "@/server/http";
import { readPhoto } from "@/server/review/read";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = requireStaff(await requestUser());
    const photo = await readPhoto(database(), actor, (await params).id);
    return new Response(new Uint8Array(photo.bytes), { headers: {
      "Content-Type": photo.contentType, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) { return apiError(error); }
}
