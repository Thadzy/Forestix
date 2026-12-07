import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cookieName, userFromToken } from "./sessions";

export const requestUser = cache(async () => userFromToken((await cookies()).get(cookieName)?.value));

export async function pageUser() {
  const user = await requestUser();
  if (!user) redirect("/login");
  return user;
}
