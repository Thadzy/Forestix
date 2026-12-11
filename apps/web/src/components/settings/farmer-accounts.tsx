"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, json, message } from "@/components/monitoring/api";
import { BusyButton, ErrorState } from "@/components/monitoring/feedback";
import { SectionHeader } from "@/components/monitoring/ui";
import { OpsDialog } from "@/components/operations/ui";
import { ReviewTable } from "@/components/review/table";
import { Button } from "@/components/ui/button";

export type FarmerAccountRow = {
  farmerId: string; code: string; name: string; userId: string | null; email: string | null; active: boolean | null;
};
type Issued = { email: string; temporaryPassword: string };

export function FarmerAccounts({ rows }: { rows: FarmerAccountRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [issued, setIssued] = useState<Issued>();
  const free = rows.filter((row) => !row.userId);
  const accounts = rows.filter((row) => row.userId);

  async function run(key: string, call: () => Promise<Issued | undefined>) {
    setBusy(key);
    setError(undefined);
    try {
      const result = await call();
      if (result) setIssued(result);
      router.refresh();
    } catch (error) { setError(message(error)); }
    finally { setBusy(undefined); }
  }

  const create = (form: HTMLFormElement) => run("create", async () => {
    const data = new FormData(form);
    const row = await api<Issued>("/api/settings/farmer-accounts",
      json("POST", { farmerId: data.get("farmerId"), email: data.get("email") }));
    form.reset();
    return row;
  });
  const update = (row: FarmerAccountRow, action: "disable" | "enable" | "reset") => run(row.userId + action, async () => {
    const result = await api<{ temporaryPassword?: string }>(`/api/settings/farmer-accounts/${row.userId}`, json("PATCH", { action }));
    return result.temporaryPassword ? { email: row.email!, temporaryPassword: result.temporaryPassword } : undefined;
  });

  return <>
    <section className="work-panel detail-block">
      <SectionHeader title="สร้างบัญชีเกษตรกร" />
      <form className="work-form" onSubmit={(event) => { event.preventDefault(); void create(event.currentTarget); }}>
        <div className="work-form-grid">
          <label>เกษตรกร
            <select name="farmerId" className="field" required disabled={!free.length} defaultValue="">
              <option value="" disabled>{free.length ? "เลือกเกษตรกร" : "เกษตรกรทุกคนมีบัญชีแล้ว"}</option>
              {free.map((row) => <option key={row.farmerId} value={row.farmerId}>{row.code} · {row.name}</option>)}
            </select>
          </label>
          <label>อีเมล<input type="email" name="email" className="field" autoComplete="off" required maxLength={200} /></label>
        </div>
        {error && <ErrorState id="FARMER_ACCOUNT">{error}</ErrorState>}
        <div className="work-actions"><BusyButton type="submit" busy={busy === "create"} disabled={!free.length || !!busy}>สร้างบัญชี</BusyButton></div>
      </form>
    </section>
    <ReviewTable label="บัญชีเกษตรกร" columns={["เกษตรกร", "อีเมล", "สถานะ", "จัดการ"]} empty="ยังไม่มีบัญชีเกษตรกร"
      rows={accounts.map((row) => ({ id: row.userId!, cells: [
        <span key="farmer"><span className="mono">{row.code}</span> {row.name}</span>,
        row.email, row.active ? "ใช้งานอยู่" : "ปิดใช้งาน",
        <span key="actions" className="flex flex-wrap gap-2">
          <BusyButton variant="outline" busy={busy === row.userId + "reset"} disabled={!!busy} onClick={() => void update(row, "reset")}>รีเซ็ตรหัสผ่าน</BusyButton>
          {row.active
            ? <BusyButton variant="outline" busy={busy === row.userId + "disable"} disabled={!!busy} onClick={() => void update(row, "disable")}>ปิดบัญชี</BusyButton>
            : <BusyButton variant="outline" busy={busy === row.userId + "enable"} disabled={!!busy} onClick={() => void update(row, "enable")}>เปิดบัญชี</BusyButton>}
        </span>,
      ] }))} />
    <OpsDialog open={!!issued} onClose={() => setIssued(undefined)} title="รหัสผ่านชั่วคราว"
      description="รหัสนี้แสดงครั้งเดียว ส่งให้เกษตรกรแล้วปิดหน้าต่าง">
      {issued && <div className="grid gap-3">
        <p>อีเมล <code>{issued.email}</code></p>
        <p>รหัสผ่าน <code data-testid="temporary-password">{issued.temporaryPassword}</code></p>
        <div className="work-actions">
          <Button variant="outline" onClick={() => void navigator.clipboard?.writeText(issued.temporaryPassword)}>คัดลอกรหัส</Button>
          <Button onClick={() => setIssued(undefined)}>ปิด</Button>
        </div>
      </div>}
    </OpsDialog>
  </>;
}
