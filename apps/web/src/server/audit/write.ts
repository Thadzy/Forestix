import { createHash, createHmac } from "node:crypto";
import { z } from "zod";
import { roleCodes } from "../../shared/domain";
import type { Transaction } from "../db/client";
import { auditLogs, provenance } from "../db/schema";

export function secureHash(value: string) {
  const secret = process.env.SESSION_SECRET;
  return secret ? createHmac("sha256", secret).update(value).digest("hex")
    : createHash("sha256").update(value).digest("hex");
}

const base = z.object({
  id: z.uuid().optional(),
  action: z.string().min(1),
  organizationId: z.uuid(),
  actorId: z.uuid().nullable(),
  actorRoles: z.array(z.enum(roleCodes)),
  entity: z.string().min(1),
  entityId: z.uuid(),
  before: z.json().optional(),
  after: z.json().optional(),
  ip: z.string().optional(),
  at: z.date().optional(),
  provenance: z.enum(provenance.enumValues),
});

export async function writeAudit(tx: Transaction, event: z.input<typeof base>) {
  const { ip, ...values } = base.parse(event);
  await tx.insert(auditLogs).values({ ...values, ipHash: ip ? secureHash("ip:" + ip) : null });
}
