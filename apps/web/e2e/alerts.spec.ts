import type { Page } from "@playwright/test";
import { expect, openPage, test } from "./fixtures";
import { managedLocal } from "./target";

async function alertFeed(page: Page) {
  const response = await page.waitForResponse((item) => new URL(item.url()).pathname === "/api/review/alerts" && item.request().method() === "GET");
  expect(response.status()).toBe(200);
  return await response.json() as { count: number; items: unknown[] };
}

test("alert badge shows a capped count and stays clear in the review queue", async ({ page, useAccount }) => {
  await useAccount("officer1");
  const bell = page.getByRole("button", { name: /^แจ้งเตือน/ });
  const dialog = page.getByRole("dialog", { name: "แจ้งเตือน" });
  let pending = alertFeed(page);
  await openPage(page, "/");
  let feed = await pending;

  if (!managedLocal && feed.count === 0) {
    await bell.click();
    await expect(dialog.getByText("ยังไม่มีแจ้งเตือนใหม่")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((key) => key.startsWith("woodsense.alerts.v1:"))!;
      localStorage.setItem(key, new Date(0).toISOString());
    });
    pending = alertFeed(page);
    await page.reload();
    feed = await pending;
    test.skip(feed.count === 0, "The remote demo has no alert history");
  }

  expect(feed.count).toBeGreaterThan(0);
  await expect(bell).toHaveText(feed.count > 99 ? "99+" : String(feed.count));
  await bell.click();
  pending = alertFeed(page);
  if (feed.count > feed.items.length) {
    await dialog.getByRole("link", { name: "ดูคิวตรวจสอบ" }).click();
  } else {
    await page.keyboard.press("Escape");
    await page.getByRole("link", { name: /คิวตรวจสอบ/ }).first().click();
  }
  await page.waitForURL((url) => url.pathname === "/review");
  expect((await pending).count).toBe(0);
  await expect(page.getByRole("button", { name: "แจ้งเตือน", exact: true })).toHaveText("");
});
