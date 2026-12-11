import { demoAccounts } from "../src/shared/domain";
import { expect, openPage, signIn, test } from "./fixtures";
import { baseURL, managedLocal } from "./target";

for (const { account, role } of demoAccounts) {
  test(`${account} signs in as ${role}`, async ({ sessionFor }) => {
    test.skip(role === "FARMER" && !managedLocal, "Requires a seed that includes the farmer account");
    await sessionFor(account);
  });
}

test("unauthenticated page redirects to login and API returns 401", async ({ page, request }) => {
  await page.goto("/cases");
  await expect(page).toHaveURL(baseURL + "/login");
  await expect(page.getByRole("heading", { name: "เข้าสู่ระบบ" })).toBeVisible();
  expect((await request.get("/api/review/alerts", { maxRedirects: 0 })).status()).toBe(401);
});

test.describe("local session lifecycle", () => {
  test.skip(!managedLocal, "Logout revokes a server session");

  test("logout removes access to protected pages", async ({ page }) => {
    await signIn(page, "officer1");
    await page.getByLabel("บัญชีผู้ใช้").click();
    await page.getByRole("button", { name: "ออกจากระบบ", exact: true }).click();
    await expect(page).toHaveURL(baseURL + "/login");
    await openPage(page, "/login");
    expect((await page.request.get("/api/review/alerts", { maxRedirects: 0 })).status()).toBe(401);
    await page.goto("/cases");
    await expect(page).toHaveURL(baseURL + "/login");
  });
});
