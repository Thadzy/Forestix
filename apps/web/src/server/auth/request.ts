import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { homeFor, isFarmer } from "./access";
import { cookieName, userFromToken } from "./sessions";

export const requestUser = cache(async () => {
  const token = (await cookies()).get(cookieName)?.value;
  return token ? userFromToken(token) : null;
});

async function signedInPageUser() {
  const user = await requestUser();
  if (!user) redirect("/login");
  return user;
}

export async function pageUser() {
  const user = await signedInPageUser();
  if (isFarmer(user)) redirect(homeFor(user));
  return user;
}

export async function farmerPageUser() {
  const user = await signedInPageUser();
  if (!isFarmer(user)) redirect(homeFor(user));
  return user;
}
