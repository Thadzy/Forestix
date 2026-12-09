import Link from "next/link";
import { Button } from "@/components/ui/button";

export function ReviewPager({ offset, limit, total, href }: { offset: number; limit: number; total: number; href: (offset: number) => string }) {
  if (total <= limit && offset === 0) return null;
  return <nav className="ops-pager" aria-label="หน้าผลลัพธ์">
    <span className="muted mono">{total > offset ? offset + 1 : 0}–{total > offset ? Math.min(offset + limit, total) : 0} / {total}</span>
    {offset > 0 && <Button asChild variant="outline" size="sm"><Link href={href(Math.max(0, offset - limit))}>ก่อนหน้า</Link></Button>}
    {offset + limit < total && <Button asChild variant="outline" size="sm"><Link href={href(offset + limit)}>ถัดไป</Link></Button>}
  </nav>;
}
