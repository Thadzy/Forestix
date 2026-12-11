import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { PageHeading, SectionHeader } from "@/components/monitoring/ui";
import { PolicyForm } from "@/components/review/policy-form";
import { FarmerAccounts } from "@/components/settings/farmer-accounts";
import { listFarmerAccounts } from "@/server/auth/farmer-accounts";
import { ReviewTable } from "@/components/review/table";
import { hasRole, orgScope, settingsRoles } from "@/server/auth/access";
import { pageUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { userRoles, users } from "@/server/db/schema";
import { opsParams } from "@/server/domain/page-params";
import { policyHistory, procurement } from "@/server/domain/policy";
import { roleLabels, type Role } from "@/shared/domain";
import { dateTime, quantity, url } from "@/shared/monitoring";

export const metadata = { title: "ตั้งค่า" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [actor, search] = await Promise.all([pageUser(), searchParams.then(opsParams)]);
  if (!hasRole(actor, settingsRoles)) forbidden();
  const db = database();
  const tab = search.tab === "users" || search.tab === "farmers" ? search.tab : "policy";
  const [active, history, accounts, farmerAccounts] = await Promise.all([
    tab === "policy" ? procurement(db, actor) : undefined,
    tab === "policy" ? policyHistory(db, actor) : [],
    tab === "users" ? db.select({ id: users.id, name: users.name, active: users.active, role: userRoles.role }).from(users)
      .leftJoin(userRoles, and(eq(userRoles.userId, users.id), orgScope(userRoles.organizationId, actor)))
      .where(orgScope(users.organizationId, actor)).orderBy(users.name, users.id, userRoles.role) : [],
    tab === "farmers" ? listFarmerAccounts(db, actor) : [],
  ]);
  const members = new Map<string, { id: string; name: string; active: boolean; roles: Role[] }>();
  for (const account of accounts) {
    const member = members.get(account.id) ?? { ...account, roles: [] };
    if (account.role) member.roles.push(account.role);
    members.set(account.id, member);
  }

  return <div className="work-page">
    <PageHeading title="ตั้งค่า" />
    <nav className="review-tabs" aria-label="ส่วนของการตั้งค่า">
      <Link href={url("/settings", { season: search.season })} aria-current={tab === "policy" ? "page" : undefined}>นโยบาย</Link>
      <Link href={url("/settings", { season: search.season, tab: "users" })} aria-current={tab === "users" ? "page" : undefined}>ผู้ใช้และบทบาท</Link>
      <Link href={url("/settings", { season: search.season, tab: "farmers" })} aria-current={tab === "farmers" ? "page" : undefined}>บัญชีเกษตรกร</Link>
    </nav>
    {active && <>
      <section className="work-panel detail-block">
        <SectionHeader title="เพิ่มนโยบายรุ่นใหม่" />
        <p>รุ่นที่ใช้อยู่ <code>{active.version || "ค่าเริ่มต้น"}</code></p>
        <PolicyForm key={active.id ?? "defaults"} yieldCap={active.yield_cap_kg_per_rai} ndviThreshold={active.ndvi_drop_threshold} />
      </section>
      <SectionHeader title="ประวัตินโยบาย" />
      <ReviewTable label="ประวัตินโยบาย" columns={["รุ่น", "เริ่มใช้", "ผลผลิตต่อไร่ (kg)", "เกณฑ์ NDVI", "เหตุผล"]}
        rows={history.map((row) => ({ id: row.id, cells: [
          <strong key="version">รุ่น {row.version}{row.id === active.id ? " · ใช้อยู่" : ""}</strong>,
          <time key="date" className="mono">{dateTime(row.effectiveAt)}</time>, quantity(row.yield_cap_kg_per_rai, 3),
          quantity(row.ndvi_drop_threshold, 4), row.reason,
        ] }))} />
    </>}
    {tab === "farmers" && <FarmerAccounts rows={farmerAccounts} />}
    {tab === "users" && <ReviewTable label="ผู้ใช้และบทบาท" columns={["ชื่อ", "บทบาท", "สถานะ"]}
      rows={[...members.values()].map((row) => ({ id: row.id, cells: [
        row.name, row.roles.map((role) => roleLabels[role]).join(" · ") || "ยังไม่มีบทบาท", row.active ? "ใช้งานอยู่" : "ปิดใช้งาน",
      ] }))} />}
  </div>;
}
