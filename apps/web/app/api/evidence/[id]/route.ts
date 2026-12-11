import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { accessiblePlot, orgScope, requireStaff } from "@/server/auth/access";
import { requestUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { evidenceFiles } from "@/server/db/schema";
import { apiError, RequestError } from "@/server/http";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = requireStaff(await requestUser());
    const id = z.uuid().parse((await params).id);
    const db = database();
    const [evidence] = await db.select().from(evidenceFiles)
      .where(and(eq(evidenceFiles.id, id), orgScope(evidenceFiles.organizationId, user)));
    const plot = evidence && await accessiblePlot(db, user, evidence.plotId);
    if (!evidence || !plot) throw new RequestError(404, "ไม่พบหลักฐาน");
    const svg = plot.forestixRef ? evidence.svg.replaceAll(plot.forestixRef, plot.code) : evidence.svg;
    return new Response(svg, {
      headers: {
        "Content-Type": "image/svg+xml",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) { return apiError(error); }
}
