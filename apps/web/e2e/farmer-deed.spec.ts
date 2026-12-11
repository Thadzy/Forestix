import sharp from "sharp";
import { expect, openPage, signIn, test } from "./fixtures";
import { baseURL, managedLocal } from "./target";

type Plot = { id: string; code: string; farmer: { code: string } };

async function staffPlots(request: import("@playwright/test").APIRequestContext): Promise<Plot[]> {
  const response = await request.get("/api/plots?limit=500");
  expect(response.status()).toBe(200);
  return (await response.json()).items;
}

test.describe("farmer and land title evidence", () => {
  test.skip(!managedLocal, "Requires migrated local demo data");

  test("farmer signs in and sees only their own plots", async ({ page, useAccount }, testInfo) => {
    await useAccount("officer1");
    const plots = await staffPlots(page.request);
    const own = plots.filter(({ farmer }) => farmer.code === "F-SYN-0001");
    const other = plots.find(({ farmer }) => farmer.code !== "F-SYN-0001")!;
    expect(own).toHaveLength(2);
    await page.context().clearCookies();
    await signIn(page, "farmer");
    await expect(page.getByRole("heading", { name: "แปลงของฉัน" })).toBeVisible();
    const list = page.getByRole("list", { name: "รายการแปลง" });
    await expect(list.getByRole("link")).toHaveCount(2);
    for (const plot of own) await expect(list.getByRole("link", { name: plot.code })).toBeVisible();
    await expect(list.getByText(other.code, { exact: true })).toHaveCount(0);
    await list.getByRole("link", { name: own[0].code }).click();
    await expect(page).toHaveURL(`${baseURL}/farm/plots/${own[0].id}`);
    await expect(page.getByRole("heading", { name: "เอกสารสิทธิ์" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "ขอบเขตแปลง" })).toBeVisible();
    await expect(page.getByLabel("แผนที่แปลง", { exact: true })).toHaveAttribute("data-ready", "true");
    await openPage(page, `/farm/plots/${other.id}`, 404);
    for (const path of ["/", "/map", `/plots/${own[0].id}`, "/transactions", "/quota", "/review", "/reports?tab=audit", "/settings"]) {
      await page.goto(path);
      await expect(page).toHaveURL(`${baseURL}/farm`);
    }
    await expect(page.getByRole("navigation")).toHaveCount(0);
    expect((await page.request.get("/api/plots")).status()).toBe(403);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(list.getByRole("link")).toHaveCount(2);
    await expect(page.getByLabel("แผนที่แปลง", { exact: true })).toHaveAttribute("data-ready", "true");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    if (process.env.E2E_A15_CAPTURE) await page.screenshot({ path: testInfo.outputPath("farm-mobile.png"), fullPage: true });
  });

  test("officer uploads a title document for the selected map plot", async ({ page, useAccount }, testInfo) => {
    await useAccount("officer1");
    await page.goto("/farm");
    await expect(page).toHaveURL(`${baseURL}/`);
    const plot = (await staffPlots(page.request)).find(({ farmer }) => farmer.code === "F-SYN-0001")!;
    await openPage(page, `/map?plot=${plot.code}`);
    await page.getByRole("button", { name: "ส่งหลักฐานโฉนด", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "ส่งหลักฐานโฉนด" });
    await expect(dialog.getByRole("combobox", { name: "แปลง", exact: true })).toHaveValue(plot.id);
    await dialog.getByRole("combobox", { name: "ประเภทเอกสาร", exact: true }).selectOption("CHANOTE");
    await dialog.getByLabel("เลขที่เอกสาร").fill("A15-E2E-001");
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "white" } }).png().toBuffer();
    await dialog.getByLabel("ไฟล์หลักฐาน").setInputFiles({
      name: "title.png", mimeType: "image/png", buffer: png,
    });
    if (process.env.E2E_A15_CAPTURE) await page.screenshot({ path: testInfo.outputPath("staff-upload.png") });
    const uploaded = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/land-documents" &&
      response.request().method() === "POST");
    await dialog.getByRole("button", { name: "ส่งหลักฐาน", exact: true }).click();
    expect((await uploaded).status()).toBe(201);
    await expect(dialog).toBeHidden();
    await openPage(page, `/plots/${plot.id}`);
    const row = page.getByRole("row").filter({ hasText: "A15-E2E-001" });
    await expect(row.getByText("รอตรวจ", { exact: true })).toBeVisible();
    await expect(row.getByRole("button", { name: "ยืนยัน", exact: true })).toBeVisible();
    if (process.env.E2E_A15_CAPTURE) await row.screenshot({ path: testInfo.outputPath("staff-document-row.png") });
    await useAccount("farmer");
    await page.setViewportSize({ width: 375, height: 812 });
    await openPage(page, `/farm/plots/${plot.id}`);
    await expect(row.getByText("รอตรวจ", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(375);
    const file = await row.getByRole("link", { name: "ดูไฟล์", exact: true }).getAttribute("href");
    expect((await page.request.get(file!)).headers()["content-type"]).toBe("image/png");
    await expect(row.getByRole("button", { name: "ยืนยัน", exact: true })).toHaveCount(0);
  });
});
