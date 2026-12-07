import { domainWrite } from "@/server/api/domain";
import { runDetection } from "@/server/anomaly/service";
import { detectionRoles } from "@/server/domain/context";

export async function POST(request: Request) {
  return domainWrite(request, detectionRoles, (db, ctx, input) => runDetection(db, ctx, input));
}
