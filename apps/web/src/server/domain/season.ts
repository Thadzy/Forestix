import { desc } from "drizzle-orm";
import { orgScope, type SessionUser } from "../auth/access";
import { cropSeasons } from "../db/schema";
import type { Reader } from "./context";

export async function activeSeason(db: Reader, actor: SessionUser, code: string | string[] | undefined, id?: string) {
  const seasons = await db.select({ id: cropSeasons.id, code: cropSeasons.code, name: cropSeasons.name }).from(cropSeasons)
    .where(orgScope(cropSeasons.organizationId, actor)).orderBy(desc(cropSeasons.startsOn));
  return seasons.find((season) => id ? season.id === id : season.code === code) ?? seasons[0];
}
