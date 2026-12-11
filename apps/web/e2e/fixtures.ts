import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { demoAccounts, demoEmail, roleLabels } from "../src/shared/domain";
import { baseURL, managedLocal, viewport } from "./target";

export type Account = typeof demoAccounts[number]["account"];
type Session = Awaited<ReturnType<BrowserContext["storageState"]>>;

export async function signIn(page: Page, account: Account) {
  const password = managedLocal ? process.env.SEED_DEMO_PASSWORD : process.env.E2E_PASSWORD;
  if (!password) throw new Error(managedLocal ? "Set SEED_DEMO_PASSWORD" : "Set E2E_PASSWORD");

  await page.goto("/login");
  await expect(page).toHaveURL(baseURL + "/login");
  // Set the uncontrolled password field without placing its value in Playwright action logs.
  await page.getByLabel("รหัสผ่าน").evaluate((field: HTMLInputElement, value) => { field.value = value; }, password);
  await page.getByLabel("อีเมล").fill(demoEmail(account));
  const identity = demoAccounts.find((item) => item.account === account)!;
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  // The first redirect can wait for Next to compile the destination in dev mode.
  await page.waitForURL(baseURL + (identity.role === "FARMER" ? "/farm" : "/"), { timeout: 60_000 });
  const menu = page.getByLabel("บัญชีผู้ใช้");
  await expect(menu.getByText(roleLabels[identity.role], { exact: true })).toBeVisible();
  await expect(menu.getByText(identity.name, { exact: true })).toBeVisible();
}

async function configureBrowser(context: BrowserContext) {
  if (!managedLocal) {
    await context.route("**/*", (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const login = request.method() === "POST" && url.origin === baseURL && url.pathname === "/login";
      return login || /^(GET|HEAD|OPTIONS)$/.test(request.method()) ? route.continue() : route.abort();
    });
  }
  // Keep app rendering checks independent of the public basemap service.
  await context.route("https://tiles.openfreemap.org/styles/positron", (route) => route.fulfill({
    json: { version: 8, sources: {}, layers: [] },
    headers: { "Access-Control-Allow-Origin": "*" },
  }));
}

export const test = base.extend<{
  useAccount: (account: Account) => Promise<void>;
}, {
  sessionFor: (account: Account) => Promise<Session>;
}>({
  sessionFor: [async ({ browser }, provide) => {
    const sessions = new Map<Account, Session>();
    await provide(async (account) => {
      const cached = sessions.get(account);
      if (cached) return cached;
      const context = await browser.newContext({ baseURL, viewport, serviceWorkers: "block" });
      try {
        await configureBrowser(context);
        await signIn(await context.newPage(), account);
        const session = await context.storageState();
        sessions.set(account, session);
        return session;
      } finally {
        await context.close();
      }
    });
  }, { scope: "worker" }],
  useAccount: async ({ context, sessionFor }, provide) => {
    await configureBrowser(context);
    await provide(async (account) => {
      const { cookies } = await sessionFor(account);
      await context.clearCookies();
      await context.addCookies(cookies);
    });
  },
});

export async function openPage(page: Page, path: string, status = 200) {
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(status);
  await expect(page).toHaveURL(new URL(path, baseURL).href);
}

export async function editableCases(page: Page, path = "/cases") {
  await openPage(page, path);
  return page.getByRole("table", { name: "รายการเคส" }).getByRole("row").filter({
    has: page.getByRole("cell", { name: /^(เปิดใหม่|คัดกรองแล้ว|กำลังตรวจสอบ)$/ }),
  }).locator('a[href^="/cases/"]');
}

export { expect };
