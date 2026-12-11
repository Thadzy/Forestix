import { after } from "next/server";
import { analysisRoles, requireStaff, requireWriteRole } from "@/server/auth/access";
import { requestUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { apiError, requestIp, verifyOrigin } from "@/server/http";
import { enqueueJob, listJobs, runJob } from "@/server/jobs/service";

export async function GET(request: Request) {
  try {
    const user = requireStaff(await requestUser());
    const limit = new URL(request.url).searchParams.get("limit") ?? undefined;
    return Response.json({ jobs: await listJobs(database(), user, limit) });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const user = requireWriteRole(await requestUser(), analysisRoles);
    const job = await enqueueJob(database(), user, await request.json(), requestIp(request.headers));
    after(() => runJob(database(), job.id, job.organizationId));
    return Response.json({ job }, { status: 202 });
  } catch (error) { return apiError(error); }
}
