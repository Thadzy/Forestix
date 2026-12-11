import { domainWrite } from "@/server/api/domain";
import { analysisRoles, requireStaff } from "@/server/auth/access";
import { requestUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { apiError } from "@/server/http";
import { compareImagery, imageryPlot, imageryQuery, imageryRefresh } from "@/server/imagery/service";
import { requestPlotReview } from "@/server/plots/review";
import { hasReviewableChange } from "@/shared/imagery";

export const maxDuration = 25;
type Route = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Route) {
  try {
    const [actor, { id }] = await Promise.all([requestUser().then(requireStaff), params]);
    const query = imageryQuery.parse(Object.fromEntries(new URL(request.url).searchParams));
    const db = database();
    const plot = await imageryPlot(db, actor, id);
    return Response.json(await compareImagery(db, plot, actor, query), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}

export function POST(request: Request, { params }: Route) {
  return domainWrite(request, analysisRoles, async (db, ctx, body) => {
    const query = imageryRefresh.parse(body);
    const plot = await imageryPlot(db, ctx.actor, (await params).id);
    const result = await compareImagery(db, plot, ctx.actor, query, ctx);
    const { before, after } = result;
    if (before.imageId && after.imageId && before.date && after.date && before.date < after.date && hasReviewableChange(result.change)) {
      await requestPlotReview(db, ctx, {
        plotIds: [plot.id], seasonId: query.seasonId,
        reason: "พบ NDVI ลดลงตามเกณฑ์นโยบายจากภาพ Sentinel-2",
        imagery: { beforeId: before.imageId, afterId: after.imageId },
      });
    }
    return result;
  });
}
