"use server";

import { headers } from "next/headers";
import { requireRole } from "../auth/access";
import { limit } from "../auth/rate-limit";
import { requestUser } from "../auth/request";
import { database } from "../db/client";
import { RequestError, requestIp } from "../http";
import { decideCase } from "./service";

export async function sendBackCase(id: string, reason: string) {
  try {
    const actor = requireRole(await requestUser(), ["OFFICER"]);
    limit("mutation:" + actor.id, 120);
    await decideCase(database(), { actor, ip: requestIp(await headers()) }, id, { action: "send_back", reason });
  } catch (error) {
    return error instanceof RequestError ? error.message : "ส่งเคสกลับไม่สำเร็จ";
  }
}
