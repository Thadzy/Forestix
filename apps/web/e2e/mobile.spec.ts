import type { Locator, Page } from "@playwright/test";
import { expect, openPage, test } from "./fixtures";
import { managedLocal } from "./target";

async function noHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => innerWidth)).toBe(375);
  await expect.poll(() => page.evaluate(() => document.scrollingElement!.scrollWidth <= innerWidth)).toBe(true);
}

async function touchTarget(target: Locator) {
  await expect(target).toBeVisible();
  await expect(target).toBeEnabled();
  await expect.poll(() => target.evaluate((element) => {
    const { left, right, width, height } = element.getBoundingClientRect();
    return left >= 0 && right <= window.innerWidth && width >= 40 && height >= 40;
  })).toBe(true);
}

test.describe("phone layouts", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  test.skip(!managedLocal, "Requires local farmer and officer accounts");

  test("farmer can open their plots and see land document status", async ({ page, useAccount }) => {
    await useAccount("farmer");
    await openPage(page, "/farm");
    await expect(page.getByLabel("แผนที่แปลง", { exact: true })).toHaveAttribute("data-ready", "true");
    const plot = page.getByRole("list", { name: "รายการแปลง" }).getByRole("link").first();
    await noHorizontalScroll(page);
    await touchTarget(plot);
    await plot.tap();
    await expect(page).toHaveURL(/\/farm\/plots\/[^/]+$/);
    await expect(page.getByRole("heading", { name: "เอกสารสิทธิ์" })).toBeVisible();
    await expect(page.getByRole("table", { name: "เอกสารสิทธิ์" }).or(page.getByText("ยังไม่มีเอกสารสิทธิ์", { exact: true }))).toBeVisible();
    await expect(page.getByLabel("แผนที่แปลง", { exact: true })).toHaveAttribute("data-ready", "true");
    await touchTarget(page.getByRole("link", { name: "กลับไปแปลงของฉัน" }));
    await noHorizontalScroll(page);
  });

  test("staff can find a case and reach assignment and visit actions", async ({ page, useAccount }) => {
    await useAccount("officer1");
    await openPage(page, "/cases");
    await noHorizontalScroll(page);
    await touchTarget(page.getByRole("button", { name: "กรอง", exact: true }));
    const caseLink = page.getByRole("table", { name: "รายการเคส" }).locator('a[href^="/cases/"]').first();
    await touchTarget(caseLink);
    await caseLink.tap();
    await expect(page.getByRole("heading", { name: "เหตุที่เปิดเคส" })).toBeVisible();
    await noHorizontalScroll(page);
    const review = page.getByRole("button", { name: "การตรวจสอบ", exact: true });
    await touchTarget(review);
    await review.tap();
    await touchTarget(page.getByRole("button", { name: "มอบหมาย", exact: true }));
    await touchTarget(page.getByRole("button", { name: "สรุปและปิดเคส", exact: true }));
    const visit = page.getByRole("button", { name: "บันทึกลงพื้นที่", exact: true });
    await touchTarget(visit);
    await noHorizontalScroll(page);
    await visit.tap();
    const dialog = page.getByRole("dialog", { name: "บันทึกลงพื้นที่" });
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByLabel("วันที่ลงพื้นที่")).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
    await touchTarget(dialog.getByRole("button", { name: "บันทึกการลงพื้นที่" }));
    await noHorizontalScroll(page);
  });

  test("staff can draw and open deed upload from the map toolbar", async ({ page, useAccount }) => {
    await useAccount("officer1");
    await openPage(page, "/map");
    await expect(page.getByLabel("แผนที่แปลง", { exact: true })).toHaveAttribute("data-ready", "true");
    await noHorizontalScroll(page);
    const toolbar = page.getByRole("group", { name: "เครื่องมือแผนที่" });
    const draw = toolbar.getByRole("button", { name: "วาดแปลง" });
    await touchTarget(draw);
    await draw.tap();
    await expect(page.getByText(/แตะแผนที่เพื่อวางจุด/)).toBeVisible();
    const canvas = page.locator(".monitor-map canvas");
    const bounds = await canvas.boundingBox();
    expect(bounds).not.toBeNull();
    for (const [x, y] of [[0.30, 0.42], [0.46, 0.42], [0.39, 0.54], [0.30, 0.42]]) {
      await canvas.tap({ position: { x: bounds!.width * x, y: bounds!.height * y } });
    }
    const register = page.getByRole("dialog", { name: "ลงทะเบียนแปลงใหม่" });
    await expect(register).toBeInViewport({ ratio: 1 });
    await noHorizontalScroll(page);
    const cancel = register.getByRole("button", { name: "ยกเลิก", exact: true });
    await touchTarget(cancel);
    await cancel.tap();
    const upload = toolbar.getByRole("button", { name: "ส่งหลักฐานโฉนด" });
    await touchTarget(upload);
    await upload.tap();
    const dialog = page.getByRole("dialog", { name: "ส่งหลักฐานโฉนด" });
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await touchTarget(dialog.getByRole("combobox", { name: "แปลง", exact: true }));
    await touchTarget(dialog.getByRole("button", { name: "ส่งหลักฐาน", exact: true }));
    await noHorizontalScroll(page);
  });
});
