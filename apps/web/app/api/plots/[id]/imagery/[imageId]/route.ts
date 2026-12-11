import { z } from "zod";
import { requireStaff } from "@/server/auth/access";
import { requestUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { missing } from "@/server/domain/context";
import { apiError } from "@/server/http";
import { cacheKey, cachedImage } from "@/server/imagery/cache";
import { maxImageBytes } from "@/server/imagery/planetary";
import { imageryPlot } from "@/server/imagery/service";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; imageId: string }> }) {
  try {
    const [actor, { id, imageId }] = await Promise.all([requestUser().then(requireStaff), params]);
    const db = database();
    const plot = await imageryPlot(db, actor, id);
    const png = await cachedImage(db, id, cacheKey(plot.geometry), z.uuid().parse(imageId));
    if (!png || png.length >= maxImageBytes) throw missing("ไม่พบภาพดาวเทียม");
    return new Response(Uint8Array.from(png), { headers: {
      "Content-Type": "image/png", "Content-Length": String(png.length),
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) { return apiError(error); }
}
