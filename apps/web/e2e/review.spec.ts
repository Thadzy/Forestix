import type { Page } from "@playwright/test";
import Papa from "papaparse";
import { editableCases, expect, openPage, test } from "./fixtures";
import { baseURL, managedLocal } from "./target";

function writeResponse(page: Page, endpoint: string, method: string) {
  return page.waitForResponse((response) => response.url() === baseURL + endpoint && response.request().method() === method);
}

test.describe("local review", () => {
  test.skip(!managedLocal, "Review writes require the isolated local database");

  test("claim, visit with photo, two-person close, feedback CSV and QA-24", async ({ page, useAccount }) => {
    await useAccount("officer1");
    const plots = await page.request.get("/api/plots?limit=500");
    expect(plots.status()).toBe(200);
    const { items } = await plots.json() as { items: { id: string; investigationStatus: string }[] };
    const inReview = items.filter((plot) => plot.investigationStatus === "IN_REVIEW");
    expect(inReview).toHaveLength(1);
    const plotId = inReview[0].id;
    const links = await editableCases(page, `/review?plotId=${plotId}`);
    await expect(links.nth(1)).toBeVisible();
    const landRows = page.getByRole("row").filter({ has: page.getByRole("cell", { name: /^(เสี่ยงสูญเสียป่า|ผลโมเดลรอตรวจ)$/ }) });
    const landLink = links.and(landRows.getByRole("link", { name: /^CASE-/ })).first();
    const path = (await landLink.getAttribute("href"))!;
    const siblingPath = (await links.evaluateAll((items) => items.map((item) => item.getAttribute("href"))))
      .find((href) => href && href !== path)!;
    const sibling = new URL(siblingPath, baseURL).pathname.split("/").at(-1)!;
    const caseCode = (await landLink.getAttribute("title"))!;
    const endpoint = "/api" + new URL(path, baseURL).pathname;
    await openPage(page, path);

    await test.step("officer1 claims the case", async () => {
      const claim = page.getByRole("button", { name: "รับเคส", exact: true });
      const response = writeResponse(page, endpoint, "PATCH");
      await claim.click();
      expect((await response).status()).toBe(200);
      await expect(claim).toBeHidden();
    });

    const photoPath = await test.step("officer1 records a visit and attaches a generated PNG", async () => {
      const png = await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 4;
        return canvas.toDataURL("image/png").split(",")[1];
      });
      await page.getByRole("button", { name: "บันทึกลงพื้นที่", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "บันทึกลงพื้นที่" });
      await dialog.getByLabel("ผลลงพื้นที่").selectOption("NO_ENCROACHMENT");
      await dialog.getByLabel("บันทึก", { exact: true }).fill("ตรวจแปลงสาธิตด้วย Playwright");
      await dialog.getByLabel(/รูปลงพื้นที่/).setInputFiles({
        name: "visit.png", mimeType: "image/png", buffer: Buffer.from(png, "base64"),
      });
      const response = writeResponse(page, endpoint + "/visits", "POST");
      await dialog.getByRole("button", { name: "บันทึกการลงพื้นที่" }).click();
      expect((await response).status()).toBe(201);
      return (await page.getByRole("link", { name: "ดูรูปลงพื้นที่" }).getAttribute("href"))!;
    });

    await test.step("officer1 proposes a decision and cannot self-confirm", async () => {
      await page.getByRole("button", { name: "สรุปและปิดเคส" }).click();
      const dialog = page.getByRole("dialog", { name: "สรุปและปิดเคส" });
      await expect(dialog.getByLabel("ผลตัดสิน")).toHaveValue("NO_ENCROACHMENT");
      const decision = writeResponse(page, endpoint, "POST");
      await dialog.getByRole("button", { name: "ส่งให้เจ้าหน้าที่อีกคนยืนยัน" }).click();
      expect((await decision).status()).toBe(200);
      await expect(page.getByText("รอเจ้าหน้าที่อีกคนยืนยันผล", { exact: true })).toBeVisible();

      const selfConfirm = await page.request.post(endpoint, {
        headers: { Origin: baseURL, "Sec-Fetch-Site": "same-origin" },
        data: { action: "confirm" },
        maxRedirects: 0,
      });
      expect(selfConfirm.status()).toBe(403);
      expect(await selfConfirm.json()).toMatchObject({ error: "ต้องให้เจ้าหน้าที่อีกคนยืนยันรายการนี้" });
    });

    await test.step("only the second officer can send back with a reason and reopen field visits", async () => {
      const sendBack = page.getByRole("button", { name: "ส่งกลับให้ตรวจเพิ่ม", exact: true });
      await expect(sendBack).toBeHidden();
      await useAccount("monitor");
      await openPage(page, path);
      await expect(sendBack).toBeHidden();

      await useAccount("officer2");
      await openPage(page, path);
      await sendBack.click();
      const dialog = page.getByRole("dialog", { name: "ส่งกลับให้ตรวจเพิ่ม" });
      const reason = dialog.getByLabel("เหตุผล");
      await reason.fill("   ");
      await dialog.getByRole("button", { name: "ส่งกลับ", exact: true }).click();
      await expect(dialog.getByRole("alert")).toContainText("กรอกเหตุผลก่อนส่ง");
      await reason.fill("ขอตรวจหลักฐานเพิ่ม");
      await dialog.getByRole("button", { name: "ส่งกลับ", exact: true }).click();
      await expect(page.getByRole("button", { name: "บันทึกลงพื้นที่", exact: true })).toBeVisible();

      await useAccount("officer1");
      const proposedAgain = await page.request.post(endpoint, {
        headers: { Origin: baseURL, "Sec-Fetch-Site": "same-origin" },
        data: { action: "close", outcome: "NO_ENCROACHMENT" },
      });
      expect(await proposedAgain.json()).toMatchObject({ awaitingConfirmation: true });
    });

    await test.step("officer2 confirms and the case is CLOSED", async () => {
      await useAccount("officer2");
      await openPage(page, path);
      await page.getByRole("button", { name: "ยืนยันผลและปิดเคส" }).click();
      const confirm = writeResponse(page, endpoint, "POST");
      await page.getByRole("dialog", { name: "ยืนยันผลและปิดเคส" }).getByRole("button", { name: "ยืนยันและปิดเคส" }).click();
      expect((await confirm).status()).toBe(200);
      await expect(page.getByText("ปิดแล้ว", { exact: true })).toBeVisible();
      await expect(page.getByText("ผู้ยืนยัน เจ้าหน้าที่ตรวจสอบ 2", { exact: true })).toBeVisible();
    });

    await test.step("photo GET and feedback CSV", async () => {
      const photo = await page.request.get(photoPath);
      expect(photo.status()).toBe(200);
      expect(photo.headers()["content-type"]).toBe("image/png");
      expect(photo.headers()["cache-control"].split(",").map((value) => value.trim())).toEqual(expect.arrayContaining(["private", "no-store"]));

      const csv = await page.request.get("/api/review/feedback");
      expect(csv.status()).toBe(200);
      expect(csv.headers()["content-type"]).toMatch(/^text\/csv/);
      const { data, errors } = Papa.parse<Record<string, string>>(await csv.text(), { header: true });
      expect(errors).toEqual([]);
      expect(data.find((row) => row.case_code === caseCode)).toMatchObject({
        officer_outcome: "NO_ENCROACHMENT", label: expect.stringMatching(/^(FP|TN)$/),
      });
    });

    await test.step("QA-24: the sibling case and its plot stay open", async () => {
      const otherCase = await page.request.get(`/api/anomalies?id=${sibling}`);
      expect(otherCase.status()).toBe(200);
      expect((await otherCase.json()).items).toEqual([expect.objectContaining({
        plotId, status: expect.stringMatching(/^(NEW|TRIAGED|IN_INVESTIGATION)$/),
      })]);
      const plot = await page.request.get(`/api/plots/${plotId}`);
      expect(plot.status()).toBe(200);
      expect((await plot.json()).plot.investigationStatus).toBe("IN_REVIEW");
    });
  });

  test("QA-25: whitespace-only visit note and decision reason show errors without a write", async ({ page, useAccount }) => {
    await useAccount("officer1");
    const path = (await (await editableCases(page)).first().getAttribute("href"))!;
    await openPage(page, path);
    const writes: string[] = [];
    await page.route(`${baseURL}/**`, (route) => {
      const request = route.request();
      if (/^(GET|HEAD|OPTIONS)$/.test(request.method())) return route.continue();
      writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
      return route.abort();
    });

    await page.getByRole("button", { name: "บันทึกลงพื้นที่", exact: true }).click();
    const visit = page.getByRole("dialog", { name: "บันทึกลงพื้นที่" });
    await visit.getByLabel("ผลลงพื้นที่").selectOption("INSUFFICIENT");
    await visit.getByLabel("บันทึก", { exact: true }).fill("   ");
    await visit.getByRole("button", { name: "บันทึกการลงพื้นที่" }).click();
    await expect(visit.getByRole("alert")).toContainText("กรอกบันทึกก่อนส่ง");
    await page.keyboard.press("Escape");
    await expect(visit).toBeHidden();

    await page.getByRole("button", { name: "สรุปและปิดเคส" }).click();
    const decision = page.getByRole("dialog", { name: "สรุปและปิดเคส" });
    await decision.getByLabel(/^เหตุผล/).fill("   ");
    await decision.getByRole("button", { name: /^(ยืนยันปิดเคส|ส่งให้เจ้าหน้าที่อีกคนยืนยัน)$/ }).click();
    await expect(decision.getByRole("alert")).toContainText("กรอกเหตุผลก่อนส่ง");
    expect(writes).toEqual([]);
  });
});
