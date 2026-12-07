import { domainRead, domainWrite, emptyBody } from "@/server/api/domain";
import { latestValidation, latestValidationPair, validateProduct } from "@/server/validation/service";

export async function GET(request: Request) {
  return domainRead(request, (db, actor) => new URL(request.url).searchParams.get("runs") === "paired"
    ? latestValidationPair(db, actor) : latestValidation(db, actor));
}

export async function POST(request: Request) {
  return domainWrite(request, ["ADMIN"], (db, ctx, input) => {
    emptyBody.parse(input);
    return validateProduct(db, ctx);
  }, { status: 201 });
}
