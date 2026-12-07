import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { DemoBanner } from "@/components/demo-banner";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

export default function NotFoundPage() {
  return (
    <>
      <DemoBanner />
      <div className="route-error">
        <h1>404</h1>
        <EmptyState icon={FileQuestion} title="ไม่พบหน้านี้"
          action={<Button asChild variant="outline"><Link href="/">กลับไปภาพรวม</Link></Button>} />
      </div>
    </>
  );
}
