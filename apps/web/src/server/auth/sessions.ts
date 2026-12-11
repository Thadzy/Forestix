import { randomBytes, randomUUID } from "node:crypto";
import { compare } from "bcryptjs";
import { and, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { database, transact, type Database, type Transaction } from "../db/client";
import { sessions, userRoles, users } from "../db/schema";
import { secureHash, writeAudit } from "../audit/write";
import { RequestError } from "../http";
import { orgScope, type SessionUser } from "./access";
import { releaseAttempt, removeExpiredBuckets, reserveLoginAttempt } from "./rate-limit";

export const cookieName = "woodsense_session";
export const sessionSeconds = 12 * 60 * 60;
export const sessionToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const credentials = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(1).max(72).refine((password) => Buffer.byteLength(password) <= 72),
});
// Valid cost-12 dummy hash keeps the bcrypt workload for unknown accounts.
const dummyHash = "$2b$12$75v/GIsOZgxYhhZT3p1W1eor3b0bbkVDiU4QtHGHDV6s1W4T6AJ9a";
const tokenHash = (token: string) => secureHash("session:" + token);

async function rolesFor(db: Database | Transaction, id: string, organizationId: string) {
  const records = await db.select({ role: userRoles.role }).from(userRoles)
    .where(and(eq(userRoles.userId, id), eq(userRoles.organizationId, organizationId)));
  return records.map(({ role }) => role);
}

export async function signIn(db: Database, input: unknown, ip: string) {
  await reserveLoginAttempt(db, secureHash("login:ip:" + ip), 10, 60);
  await removeExpiredBuckets(db);
  const result = credentials.safeParse(input);
  if (!result.success) throw new RequestError(400, "กรอกอีเมลและรหัสผ่านให้ถูกต้อง");
  const { email, password } = result.data;
  const accountKey = secureHash("login:account:" + email);
  const expiresAt = await reserveLoginAttempt(db, accountKey, 10, 15 * 60);
  const [user] = await db.select().from(users).where(eq(users.email, email));
  const correct = await compare(password, user?.passwordHash || dummyHash);
  if (!user || !user.active || !correct) {
    throw new RequestError(401, "อีเมลหรือรหัสผ่านไม่ถูกต้อง");
  }
  await releaseAttempt(db, accountKey, expiresAt);

  const token = randomBytes(32).toString("base64url");
  const sessionId = randomUUID();
  await transact(db, async (tx) => {
    const roles = await rolesFor(tx, user.id, user.organizationId);
    if (roles.length === 0 || (roles.includes("FARMER") && !user.farmerId)) {
      throw new RequestError(403, "บัญชียังไม่มีสิทธิ์เข้าระบบ");
    }
    const expiresAt = new Date(Date.now() + sessionSeconds * 1000);
    await tx.insert(sessions).values({
      id: sessionId, organizationId: user.organizationId, userId: user.id,
      createdBy: user.id, tokenHash: tokenHash(token), expiresAt, provenance: user.provenance,
    });
    await writeAudit(tx, {
      organizationId: user.organizationId, actorId: user.id, actorRoles: roles, action: "LOGIN",
      entity: "sessions", entityId: sessionId, after: { expiresAt: expiresAt.toISOString() }, ip, provenance: user.provenance,
    });
  });
  return token;
}

export async function userFromToken(token: string | undefined, db: Database = database()): Promise<SessionUser | null> {
  if (!sessionToken.safeParse(token).success || !token) return null;
  const [row] = await db.select({
    id: users.id, name: users.name, supplierId: users.supplierId, farmerId: users.farmerId,
    organizationId: users.organizationId, sessionId: sessions.id,
  }).from(sessions)
    .innerJoin(users, and(eq(sessions.userId, users.id), eq(sessions.organizationId, users.organizationId)))
    .where(and(eq(sessions.tokenHash, tokenHash(token)), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date()), eq(users.active, true)));
  if (!row) return null;
  const roles = await rolesFor(db, row.id, row.organizationId);
  return roles.length && (!roles.includes("FARMER") || row.farmerId) ? { ...row, roles } : null;
}

export async function signOut(db: Database, user: SessionUser, ip: string) {
  await transact(db, async (tx) => {
    const revokedAt = new Date();
    const [revoked] = await tx.update(sessions).set({ revokedAt, updatedAt: revokedAt })
      .where(and(eq(sessions.id, user.sessionId), eq(sessions.userId, user.id), orgScope(sessions.organizationId, user), isNull(sessions.revokedAt)))
      .returning();
    if (revoked) {
      await writeAudit(tx, {
        organizationId: user.organizationId, actorId: user.id, actorRoles: user.roles, action: "LOGOUT",
        entity: "sessions", entityId: user.sessionId, after: { revokedAt: revokedAt.toISOString() }, ip, provenance: revoked.provenance,
      });
    }
  });
}

export function cookieSettings() {
  const secure = process.env.NODE_ENV === "production" || process.env.APP_BASE_URL?.startsWith("https://") === true;
  return { httpOnly: true, sameSite: "lax" as const, secure, path: "/" };
}
