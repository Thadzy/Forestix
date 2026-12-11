import { editableCases, expect, openPage, test } from "./fixtures";
import { baseURL, managedLocal } from "./target";

test("MONITOR cannot use the case write controls", async ({ page, useAccount }) => {
  await useAccount("monitor");
  const path = await (await editableCases(page)).first().getAttribute("href");
  await openPage(page, path!);
  for (const name of ["รับเคส", "มอบหมาย", "บันทึกลงพื้นที่", "สรุปและปิดเคส", "ยืนยันผลและปิดเคส"]) {
    const button = page.getByRole("button", { name, exact: true });
    if (await button.isVisible()) await expect(button).toBeDisabled();
    else await expect(button).toBeHidden();
  }
});

test.describe("local write authorization", () => {
  test.skip(!managedLocal, "These checks send POST requests");

  test("MONITOR receives role-based 403 for policy and field visit POSTs", async ({ page, useAccount }) => {
    await useAccount("monitor");
    const path = await (await editableCases(page)).first().getAttribute("href");
    const caseId = new URL(path!, baseURL).pathname.split("/").at(-1);
    for (const endpoint of ["/api/settings/policy", "/api/review/" + caseId + "/visits"]) {
      const response = await page.request.post(endpoint, {
        headers: { Origin: baseURL, "Sec-Fetch-Site": "same-origin" },
        data: {},
        maxRedirects: 0,
      });
      expect(response.status(), endpoint).toBe(403);
      expect(await response.json()).toMatchObject({ error: "คุณไม่มีสิทธิ์เข้าถึงหน้านี้" });
    }
  });
});
