"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cookieName, cookieSettings, sessionSeconds, signIn, signOut } from "@/server/auth/sessions";
import { requestUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { RequestError, requestIp } from "@/server/http";

export async function login(_state: string, form: FormData): Promise<string> {
  const [jar, requestHeaders] = await Promise.all([cookies(), headers()]);
  try {
    const token = await signIn(database(), { email: form.get("email"), password: form.get("password") }, requestIp(requestHeaders));
    jar.set(cookieName, token, { ...cookieSettings(), maxAge: sessionSeconds });
  } catch (error) {
    return error instanceof RequestError ? error.message : "เข้าสู่ระบบไม่สำเร็จ ลองใหม่อีกครั้ง";
  }
  redirect("/");
}

export async function logout() {
  const [user, jar, requestHeaders] = await Promise.all([requestUser(), cookies(), headers()]);
  if (user) await signOut(database(), user, requestIp(requestHeaders));
  jar.set(cookieName, "", { ...cookieSettings(), maxAge: 0 });
  redirect("/login");
}
