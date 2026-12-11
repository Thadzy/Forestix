import Link from "next/link";
import { Button } from "@/components/ui/button";
import { farmerPageUser } from "@/server/auth/request";
import { roleLabels } from "@/shared/domain";
import { logout } from "../(auth)/login/actions";

export default async function FarmerLayout({ children }: { children: React.ReactNode }) {
  const user = await farmerPageUser();
  return <>
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
        <Link href="/farm" className="inline-flex min-h-10 items-center text-lg font-semibold">WoodSense</Link>
        <div role="group" aria-label="บัญชีผู้ใช้" className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm">
          <span className="wrap-anywhere">{user.name}</span><span className="muted">{roleLabels.FARMER}</span>
          <form action={logout}><Button type="submit" variant="outline" size="lg">ออกจากระบบ</Button></form>
        </div>
      </div>
    </header>
    <main className="work-page farm-page mx-auto max-w-6xl grid-cols-[minmax(0,1fr)] px-4 py-5 sm:px-6 sm:py-6">{children}</main>
  </>;
}
