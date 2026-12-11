import Link from "next/link";
import "@xyflow/react/dist/style.css";
import { PageHeading } from "@/components/monitoring/ui";
import { pageUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { opsParams } from "@/server/domain/page-params";
import { activeSeason } from "@/server/domain/season";
import { url } from "@/shared/monitoring";
import { QuotaTab } from "./quota";
import { TraceTab } from "./trace";
import { TransactionsTab } from "./transactions";

export const metadata = { title: "การรับซื้อ" };

const tabs = {
  transactions: { label: "รายการรับซื้อ", View: TransactionsTab },
  quota: { label: "โควตาแปลง", View: QuotaTab },
  trace: { label: "เส้นทางล็อต", View: TraceTab },
};

export default async function PurchasingPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [actor, search] = await Promise.all([pageUser(), searchParams.then(opsParams)]);
  const season = await activeSeason(database(), actor, search.season);
  const tab = search.tab === "quota" || search.tab === "trace" ? search.tab : "transactions";
  const { View } = tabs[tab];
  return <div className="work-page purchasing-page">
    <PageHeading title="การรับซื้อ" />
    <nav className="review-tabs" aria-label="ส่วนของการรับซื้อ">
      {Object.entries(tabs).map(([key, { label }]) => <Link key={key}
        href={url("/purchasing", { season: season?.code, tab: key })}
        aria-current={tab === key ? "page" : undefined}>{label}</Link>)}
    </nav>
    <View actor={actor} season={season} search={search} />
  </div>;
}
