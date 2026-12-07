import { domainWrite } from "@/server/api/domain";
import { detectionRoles } from "@/server/domain/context";
import { requestPlotReview } from "@/server/plots/review";

export function POST(request: Request) {
  return domainWrite(request, detectionRoles, requestPlotReview);
}
