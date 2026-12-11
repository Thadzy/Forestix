import type { Page } from "@playwright/test";
import { join } from "node:path";
import { editableCases, expect, openPage, test } from "./fixtures";
import { baseURL, managedLocal } from "./target";

const screenshots = process.env.E2E_SHOT_DIR;
const tileHost = "https://tiles.openfreemap.org";
async function reloadWithBasemap(page: Page) {
  const map = page.locator(".map-canvas");
  await expect(map).toHaveAttribute("data-ready", "true");
  if (!screenshots) return;
  await page.route(tileHost + "/styles/positron", (route) => route.continue());
  const tiles = page.waitForResponse((response) => response.url().startsWith(tileHost + "/")
    && response.url().includes(".pbf") && response.ok(), { timeout: 12_000 }).catch(() => null);
  await page.reload();
  await expect(map).toHaveAttribute("data-ready", "true");
  await tiles;
}

async function shot(page: Page, name: string) {
  if (!screenshots) return;
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: join(screenshots, name + ".png"), animations: "disabled" });
}

test.describe("navigation and purchasing", () => {
  test.skip(!managedLocal, "Exercises the new navigation and local demo data");

  test("legacy links redirect and keep filters, selections and case IDs", async ({ page, useAccount }) => {
    await useAccount("officer1");
    const caseLink = (await (await editableCases(page)).first().getAttribute("href"))!;
    const detail = new URL(caseLink, baseURL);
    const id = detail.pathname.split("/").at(-1)!;
    const season = detail.searchParams.get("season")!;
    const pairs = [
      ["/anomalies?severity=HIGH&season=" + season, "/cases", { severity: "HIGH", season }],
      ["/review?assignee=mine&season=" + season, "/cases", { assignee: "mine", season }],
      ["/anomalies?case=" + id + "&season=" + season + "&extra=1&extra=2", detail.pathname, { season }],
      ["/review?case=" + id + "&season=" + season, detail.pathname, { season }],
      ["/review/" + id + "?season=" + season, detail.pathname, { season }],
      ["/transactions?type=PURCHASE&season=" + season, "/purchasing", { tab: "transactions", type: "PURCHASE", season }],
      ["/quota?filter=over&season=" + season, "/purchasing", { tab: "quota", filter: "over", season }],
      ["/quota?tab=balance&level=LOT&season=" + season, "/purchasing", { tab: "quota", view: "balance", level: "LOT", season }],
      ["/quota?tab=alerts&season=" + season, "/purchasing", { tab: "quota", view: "alerts", season }],
      ["/trace?view=tree&season=" + season, "/purchasing", { tab: "trace", view: "tree", season }],
    ] as const;
    for (const [from, pathname, params] of pairs) {
      const response = await page.request.get(from, { maxRedirects: 0 });
      expect(response.status(), from).toBe(307);
      await page.goto(from);
      await expect(page).toHaveURL((url) => url.pathname === pathname &&
        Object.entries(params).every(([key, value]) => url.searchParams.get(key) === value) &&
        (!from.includes("extra=") || url.searchParams.getAll("extra").join(",") === "1,2"));
      await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
    }
  });

  test("purchasing tabs show tables and a fitted path from plots to the factory", async ({ page, useAccount }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    await useAccount("officer1");
    await openPage(page, "/purchasing");
    const tabs = page.getByRole("navigation", { name: "ส่วนของการรับซื้อ" });
    const transactions = tabs.getByRole("link", { name: "รายการรับซื้อ" });
    await expect(transactions).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("table", { name: "รายการธุรกรรม" })).toBeVisible();
    await expect(page.getByRole("button", { name: "สร้างธุรกรรม", exact: true })).toBeEnabled();
    await shot(page, "05-transactions");
    await tabs.getByRole("link", { name: "โควตาแปลง" }).click();
    await expect(page.getByRole("table", { name: "โควตารับซื้อรายแปลง" })).toBeVisible();
    await expect(page.getByRole("button", { name: "กรอง", exact: true })).toBeEnabled();
    await shot(page, "06-quota");
    await page.getByRole("link", { name: "สมดุลสต็อก" }).click();
    await expect(page.getByRole("table", { name: "สมดุลมวล", exact: true })).toBeVisible();
    await tabs.getByRole("link", { name: "เส้นทางล็อต" }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/purchasing" && url.searchParams.get("tab") === "trace");
    const canvas = page.locator(".ops-trace-canvas");
    const nodes = canvas.locator(".react-flow__node");
    const plot = nodes.filter({ hasText: /^.*แปลง$/ }).first();
    const factory = nodes.filter({ hasText: /^.*โรงงาน(?: · เสี่ยงสูง)?$/ }).first();
    await expect(plot).toBeVisible();
    await expect(factory).toBeVisible();
    await expect(canvas.locator(".react-flow__edge-path").first()).toHaveAttribute("d", /^M/);
    await expect.poll(async () => {
      const [bounds, start, end] = await Promise.all([canvas.boundingBox(), plot.boundingBox(), factory.boundingBox()]);
      if (!bounds || !start || !end) return false;
      return [start, end].every((node) => node.x >= bounds.x + 40 && node.x + node.width <= bounds.x + bounds.width - 16 &&
        node.y >= bounds.y + 10 && node.y + node.height <= bounds.y + bounds.height - 10);
    }).toBe(true);
    await shot(page, "07-trace");
    await page.getByRole("link", { name: "ดูแบบต้นไม้" }).click();
    await expect(page.getByLabel("เส้นทางแบบต้นไม้")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("overview clicks a rendered plot and opens its details", async ({ page, useAccount }) => {
    await useAccount("officer1");
    await openPage(page, "/");
    await expect(page.locator(".overview-kpi")).toHaveCount(5);
    await expect(page.locator(".overview-map .map-canvas")).toHaveAttribute("data-ready", "true");
    const canvas = page.locator(".overview-map canvas");
    // With the blank test basemap, the plot fill colors identify real clickable map features.
    let position: { x: number; y: number } | undefined;
    await expect.poll(async () => {
      const image = (await canvas.screenshot({ scale: "css" })).toString("base64");
      position = await page.evaluate(async (image) => {
        const source = new Image();
        source.src = "data:image/png;base64," + image;
        await source.decode();
        const sample = document.createElement("canvas");
        sample.width = source.width;
        sample.height = source.height;
        const context = sample.getContext("2d")!;
        context.drawImage(source, 0, 0);
        const { data } = context.getImageData(0, 0, sample.width, sample.height);
        const colors = new Set([0x2f8f57, 0xd69e2e, 0xc2362b, 0x94a3b8]);
        for (let y = 48; y < sample.height - 48; y++) {
          for (let x = 48; x < sample.width - 48; x++) {
            const i = (y * sample.width + x) * 4;
            if (colors.has(data[i] * 65536 + data[i + 1] * 256 + data[i + 2])) return { x, y };
          }
        }
      }, image);
      return Boolean(position);
    }).toBe(true);
    await canvas.hover({ position });
    await expect(canvas).toHaveCSS("cursor", "pointer");
    await canvas.click({ position });
    const popover = page.getByRole("region", { name: "ข้อมูลแปลง" });
    await expect(popover).toBeVisible();
    await expect(popover.getByText(/ไร่/)).toBeVisible();
    await expect(popover.getByRole("link", { name: "เปิดหน้าแปลง" })).toHaveAttribute("href", /^\/plots\//);
    if (screenshots) {
      await reloadWithBasemap(page);
      await canvas.click({ position });
      await expect(popover).toBeVisible();
      await shot(page, "01-overview");
    }
    await popover.getByRole("button", { name: "ปิด", exact: true }).click();
    await expect(popover).toBeHidden();
  });

  test("case filters submit and case links open the single workspace", async ({ page, useAccount }) => {
    await useAccount("officer1");
    await openPage(page, "/plots");
    await expect(page.getByRole("heading", { name: "ทะเบียนแปลง", exact: true })).toBeVisible();
    await shot(page, "02-plots");
    const links = await editableCases(page);
    await expect(page.getByLabel("สถานะ", { exact: true })).toHaveValue("OPEN");
    await expect(page.getByRole("button", { name: "ตรวจหาความผิดปกติ", exact: true })).toBeEnabled();
    await shot(page, "03-cases");
    const first = (await links.first().getAttribute("href"))!;
    await openPage(page, first);
    await expect(page.getByRole("heading", { name: "เหตุที่เปิดเคส" })).toBeVisible();
    await expect(page.getByRole("button", { name: "มอบหมาย", exact: true })).toBeVisible();
    if (screenshots && await page.locator(".detail-map-frame").count()) await reloadWithBasemap(page);
    await shot(page, "04-case-detail");
    await openPage(page, "/cases");
    await page.getByLabel("ความรุนแรง", { exact: true }).selectOption("HIGH");
    await page.getByRole("button", { name: "กรอง", exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/cases" && url.searchParams.get("severity") === "HIGH");
    const levels = page.getByRole("table", { name: "รายการเคส" }).locator('td[data-label="ความรุนแรง"]');
    expect(await levels.allTextContents()).toEqual(expect.arrayContaining(["สูง"]));
    expect(new Set(await levels.allTextContents())).toEqual(new Set(["สูง"]));
  });
});
