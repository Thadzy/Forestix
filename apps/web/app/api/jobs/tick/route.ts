import { requireStaff } from "@/server/auth/access";
import { requestUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { apiError } from "@/server/http";
import { requireCron, tickJobs } from "@/server/jobs/service";

export const dynamic = "force-dynamic";

async function tick(request: Request) {
  try {
    const user = await requestUser();
    if (user) requireStaff(user);
    requireCron(request.headers.get("authorization"));
    return Response.json({ evaluated: await tickJobs(database()) });
  } catch (error) { return apiError(error); }
}

export { tick as GET, tick as POST };
