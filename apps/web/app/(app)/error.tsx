"use client";

import { ErrorState } from "@/components/monitoring/feedback";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorState id={error.digest ?? "PAGE-LOAD"} retry={reset}>โหลดข้อมูลหน้านี้ไม่ได้</ErrorState>;
}
