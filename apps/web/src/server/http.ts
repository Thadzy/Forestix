import { z } from "zod";

export class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function apiError(error: unknown) {
  if (error instanceof RequestError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof z.ZodError || error instanceof SyntaxError) {
    return Response.json({ error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 });
  }
  return Response.json({ error: "ระบบทำรายการไม่สำเร็จ" }, { status: 500 });
}

export function requestIp(headers: Headers) {
  if (!process.env.APP_BASE_URL) return "local";
  return headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
}

export function verifyOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const expected = new URL(process.env.APP_BASE_URL || request.url).origin;
  if ((origin && origin !== expected) || request.headers.get("sec-fetch-site") === "cross-site") {
    throw new RequestError(403, "คุณไม่มีสิทธิ์ทำรายการนี้");
  }
}
