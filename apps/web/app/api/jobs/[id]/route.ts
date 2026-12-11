import { analysisRoles, requireStaff, requireWriteRole } from "@/server/auth/access";
import { requestUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { apiError, requestIp, verifyOrigin } from "@/server/http";
import { cancelJob, readJob } from "@/server/jobs/service";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const user = requireStaff(await requestUser());
    const { id } = await params;
    return Response.json({ job: await readJob(database(), user, id) });
  } catch (error) { return apiError(error); }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    verifyOrigin(request);
    const user = requireWriteRole(await requestUser(), analysisRoles);
    const { id } = await params;
    const job = await cancelJob(database(), user, id, requestIp(request.headers));
    return Response.json({ job });
  } catch (error) { return apiError(error); }
}
