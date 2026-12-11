import { requireStaff } from "@/server/auth/access";
import { requestUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { apiError } from "@/server/http";
import { searchRecords } from "@/server/search";

export async function GET(request: Request) {
  try {
    const user = requireStaff(await requestUser());
    const query = new URL(request.url).searchParams.get("q");
    return Response.json(await searchRecords(database(), user, query), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}
