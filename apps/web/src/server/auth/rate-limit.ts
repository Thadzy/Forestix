import { RequestError } from "../http";

const limits = new Map<string, { count: number; expiresAt: number }>();
export function limit(key: string, maximum: number, windowMs = 60_000) {
  const now = Date.now();
  const item = limits.get(key);
  if (item && item.expiresAt > now) {
    if (item.count >= maximum) throw new RequestError(429, "ทำรายการถี่เกินไป กรุณาลองใหม่ภายหลัง");
    item.count += 1;
    return;
  }
  for (const [entry, window] of limits) {
    if (window.expiresAt <= now) limits.delete(entry);
  }
  if (limits.size >= 10_000) throw new RequestError(429, "ทำรายการถี่เกินไป กรุณาลองใหม่ภายหลัง");
  limits.set(key, { count: 1, expiresAt: now + windowMs });
}
