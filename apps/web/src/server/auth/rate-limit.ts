import { and, eq, inArray, lte, or, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { rateLimitBuckets as buckets } from "../db/schema";
import { RequestError } from "../http";

const expired = lte(buckets.expiresAt, sql`statement_timestamp()`);
const limitMessage = "ทำรายการถี่เกินไป กรุณาลองใหม่ภายหลัง";

export async function reserveLoginAttempt(db: Database, key: string, maximum: number, windowSeconds: number) {
  const expiresAt = sql`statement_timestamp() + ${windowSeconds} * interval '1 second'`;
  const [bucket] = await db.insert(buckets).values({ key, expiresAt, count: 1 })
    .onConflictDoUpdate({
      target: buckets.key,
      set: {
        expiresAt: sql`case when ${expired} then excluded.expires_at else ${buckets.expiresAt} end`,
        count: sql`case when ${expired} then 1 else ${buckets.count} + 1 end`,
      },
      setWhere: or(expired, sql`${buckets.count} < ${maximum}`),
    })
    .returning();
  if (!bucket) throw new RequestError(429, limitMessage);
  return bucket.expiresAt;
}

export async function releaseAttempt(db: Database, key: string, expiresAt: Date) {
  // Release successful credential checks only from the window that reserved them.
  await db.update(buckets).set({ count: sql`${buckets.count} - 1` })
    .where(and(eq(buckets.key, key), eq(buckets.expiresAt, expiresAt)));
}

export async function removeExpiredBuckets(db: Database) {
  await db.delete(buckets).where(inArray(buckets.key, db.select({ key: buckets.key }).from(buckets)
    .where(expired).orderBy(buckets.expiresAt).limit(100).for("update", { skipLocked: true })));
}

// Non-login endpoints keep their existing process-local throttle.
const limits = new Map<string, { count: number; expiresAt: number }>();
export function limit(key: string, maximum: number, windowMs = 60_000) {
  const now = Date.now();
  const item = limits.get(key);
  if (item && item.expiresAt > now) {
    if (item.count >= maximum) throw new RequestError(429, limitMessage);
    item.count += 1;
    return;
  }
  for (const [entry, window] of limits) {
    if (window.expiresAt <= now) limits.delete(entry);
  }
  if (limits.size >= 10_000) throw new RequestError(429, limitMessage);
  limits.set(key, { count: 1, expiresAt: now + windowMs });
}
