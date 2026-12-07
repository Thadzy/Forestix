import { and, count, desc, eq, notInArray } from "drizzle-orm";
import { AppShell } from "@/components/app-shell";
import { orgScope, settingsRoles } from "@/server/auth/access";
import { pageUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { anomalyCases, cropSeasons } from "@/server/db/schema";
import { adapterModeSchema } from "@/server/forestix/contracts";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const user = await pageUser();
  const db = database();
  const [seasons, [reviews]] = await Promise.all([
    db.select({ code: cropSeasons.code, name: cropSeasons.name }).from(cropSeasons)
      .where(orgScope(cropSeasons.organizationId, user)).orderBy(desc(cropSeasons.startsOn)),
    db.select({ count: count() }).from(anomalyCases)
      .where(and(orgScope(anomalyCases.organizationId, user), eq(anomalyCases.assigneeId, user.id),
        notInArray(anomalyCases.status, ["CLOSED", "RESOLVED_FALSE_POSITIVE", "RESOLVED_CONFIRMED"]))),
  ]);
  return (
    <AppShell userName={user.name} roles={user.roles} admin={user.roles.includes("ADMIN")}
      settingsAccess={user.roles.some((role) => settingsRoles.some((allowed) => allowed === role))}
      seasons={seasons} version={process.env.WOODSENSE_VERSION ?? "unknown"}
      mode={adapterModeSchema.safeParse(process.env.FORESTIX_MODE || "OFFLINE").data ?? "—"} reviewCount={reviews.count}>
      {children}
    </AppShell>
  );
}
