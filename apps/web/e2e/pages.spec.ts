import { navigation } from "../src/shared/navigation";
import { expect, openPage, test } from "./fixtures";

test("officer1 loads the main pages and the audit tab without browser errors", async ({ page, useAccount }) => {
  await useAccount("officer1");
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });

  const paths = navigation.filter(({ slug }) => slug !== "settings").map(({ slug }) => "/" + slug);
  for (const path of [...paths, "/reports?tab=audit"]) {
    await test.step(path, async () => {
      const alerts = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/review/alerts" &&
        response.request().method() === "GET");
      await openPage(page, path);
      await expect(page.getByRole("main").getByRole("heading", { level: 1 }).first()).toBeVisible();
      expect((await alerts).status()).toBe(200);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      expect(errors, path).toEqual([]);
    });
  }
});

for (const [account, status] of [["officer1", 403], ["monitor", 403], ["admin", 200]] as const) {
  test(`${account} receives ${status} for /settings`, async ({ page, useAccount }) => {
    await useAccount(account);
    await openPage(page, "/settings", status);
    if (status === 200) await expect(page.getByRole("heading", { name: "ตั้งค่า", exact: true })).toBeVisible();
  });
}
