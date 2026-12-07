import { domainWrite } from "@/server/api/domain";
import { importPlots } from "@/server/plots/service";
import { plotWriters } from "@/server/domain/context";

export async function POST(request: Request) {
  return domainWrite(request, plotWriters, (db, ctx, input) => importPlots(db, ctx, input), { upload: true });
}
