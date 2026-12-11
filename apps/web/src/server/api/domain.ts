import { z } from "zod";
import { uploadLimit } from "@/shared/operations";
import type { Role } from "../../shared/domain";
import { requireStaff, requireWriteRole, type SessionUser } from "../auth/access";
import { requestUser } from "../auth/request";
import { limit } from "../auth/rate-limit";
import { database, type Database } from "../db/client";
import type { Mutation } from "../domain/context";
import { apiError, RequestError, requestIp, verifyOrigin } from "../http";

export const bodyLimit = uploadLimit;
export const emptyBody = z.strictObject({});

export async function readJson(request: Request) {
  const length = Number(request.headers.get("content-length") ?? 0);
  const tooLarge = () => new RequestError(413, "ข้อมูลที่ส่งต้องไม่เกิน 4 MB");
  if (length > bodyLimit) throw tooLarge();
  if (!request.body) return {};
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) {
    throw new RequestError(415, "ต้องส่ง Content-Type เป็น application/json");
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let json = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > bodyLimit) {
        await reader.cancel().catch(() => undefined);
        throw tooLarge();
      }
      try { json += decoder.decode(value, { stream: true }); }
      catch { throw new RequestError(400, "ข้อมูลต้องเข้ารหัส UTF-8"); }
    }
    try { json += decoder.decode(); }
    catch { throw new RequestError(400, "ข้อมูลต้องเข้ารหัส UTF-8"); }
  } finally {
    reader.releaseLock();
  }
  return json ? JSON.parse(json) as unknown : {};
}

export async function domainRead(request: Request,
  handler: (db: Database, actor: SessionUser, query: Record<string, string>) => Promise<unknown>) {
  try {
    const actor = requireStaff(await requestUser());
    const query = Object.fromEntries(new URL(request.url).searchParams);
    return Response.json(await handler(database(), actor, query), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}

export async function domainWrite(request: Request, roles: readonly Role[],
  handler: (db: Database, ctx: Mutation, body: unknown) => Promise<unknown>,
  options: { status?: number; upload?: boolean; multipart?: boolean; multipartLimit?: number } = {}) {
  try {
    verifyOrigin(request);
    const actor = requireWriteRole(await requestUser(), roles);
    limit("mutation:" + actor.id, 120);
    const input = options.multipart ? await readMultipart(request, options.multipartLimit ?? bodyLimit) : await readJson(request);
    if (options.upload) limit("import:" + actor.id, 10, 60 * 60_000);
    return Response.json(await handler(database(), { actor, ip: requestIp(request.headers) }, input), {
      status: options.status ?? 200, headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) { return apiError(error); }
}

async function readMultipart(request: Request, maxBytes: number) {
  const tooLarge = () => new RequestError(413, "ข้อมูลที่ส่งต้องไม่เกิน 4 MB");
  if (Number(request.headers.get("content-length")) > maxBytes) throw tooLarge();
  const contentType = request.headers.get("content-type") ?? "";
  if (!request.body || !/^multipart\/form-data;/i.test(contentType)) throw new RequestError(415, "ต้องส่งไฟล์แบบ multipart/form-data");
  let size = 0;
  const stream = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > maxBytes) throw tooLarge();
      controller.enqueue(chunk);
    },
  }));
  try {
    return await new Response(stream, { headers: { "Content-Type": contentType } }).formData();
  } catch {
    if (size > maxBytes) throw tooLarge();
    throw new RequestError(400, "อ่านไฟล์แนบไม่ได้");
  }
}
