import { StatusChip } from "./ui";
import type { assessMassBalance } from "@/server/risk/engine";

export function BalanceRisk({ risk }: { risk?: ReturnType<typeof assessMassBalance> | null }) {
  if (!risk) return "—";
  return <div className="flex flex-wrap items-center gap-2">
    <StatusChip kind="risk" value={risk.level} tooltip={risk.reasons[0]?.message_th} />
    <span className="mono whitespace-nowrap">{risk.score} คะแนน</span>
    {risk.reasons[0] && <small className="muted basis-full">{risk.reasons[0].message_th}</small>}
  </div>;
}
