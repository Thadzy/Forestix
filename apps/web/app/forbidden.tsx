import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

export default function ForbiddenPage() {
  return (
    <div className="route-error">
      <h1>403</h1>
      <EmptyState icon={ShieldAlert} title="คุณไม่มีสิทธิ์เข้าถึงหน้านี้"
        action={<Button asChild variant="outline"><Link href="/">กลับไปภาพรวม</Link></Button>} />
    </div>
  );
}
