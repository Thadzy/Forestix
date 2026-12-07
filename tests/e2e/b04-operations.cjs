const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium, expect: playwrightExpect } = require("@playwright/test");
const Papa = require("papaparse");
const { zipSync, strToU8 } = require("fflate");
const expect = playwrightExpect.configure({ timeout: 15_000 });

const base = process.env.WOODSENSE_TEST_URL ?? "http://localhost:3144";
const output = "_codex_out/screens/b04";
const routes = ["transactions", "quota", "trace", "anomalies", "data"];
const capture = !process.argv.includes("--flows-only");
const suffix = Date.now().toString(36).toUpperCase();
const seasonCode = "2025-main";
const query = (route, filters) => route + "?" + new URLSearchParams(filters).toString();
const date = (value) => value + "T09:00:00+07:00";
const quantity = (value) => new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(value);
const percent = (value) => new Intl.NumberFormat("en", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value) + "%";
const file = (name, buffer, mimeType = "text/csv") => ({ name, buffer: Buffer.from(buffer), mimeType });

async function signIn(page, role) {
  await page.goto(base + "/login", { waitUntil: "domcontentloaded" });
  await page.locator('input[type="email"]').fill(role + "@demo.woodsense.test");
  assert(process.env.SEED_DEMO_PASSWORD, "Set SEED_DEMO_PASSWORD for the isolated test database");
  await page.locator('input[type="password"]').fill(process.env.SEED_DEMO_PASSWORD);
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/");
}

async function open(page, route) {
  const response = await page.goto(base + route, { waitUntil: "domcontentloaded" });
  assert.equal(response.status(), 200, route);
  await expect(page.locator("main h1")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}
function button(page, name) { return page.getByRole("button", { name, exact: true }); }
function link(page, name) { return page.getByRole("link", { name, exact: true }); }
function dialog(page) { return page.getByRole("dialog"); }
async function get(page, endpoint) {
  const response = await page.request.get(base + endpoint);
  assert.equal(response.status(), 200, endpoint);
  return response.json();
}
function mutate(page, method, endpoint, body) {
  return page.request.fetch(base + endpoint, { method, data: body, headers: { origin: base } });
}
async function onResponse(page, endpoint, method, action, status = 200) {
  const waiting = page.waitForResponse((r) => new URL(r.url()).pathname === endpoint && r.request().method() === method);
  await action();
  const response = await waiting;
  const data = await response.json();
  assert.equal(response.status(), status, endpoint + " " + JSON.stringify(data));
  return data;
}
async function onReload(page, endpoint, method, action, status = 200) {
  const waiting = page.waitForResponse((r) => new URL(r.url()).pathname === endpoint && r.request().method() === method);
  const reload = page.waitForNavigation({ waitUntil: "domcontentloaded" });
  await action();
  assert.equal((await waiting).status(), status, endpoint);
  await reload;
}
async function download(page, trigger, name) {
  const waiting = page.waitForEvent("download");
  await trigger.click();
  const item = await waiting;
  assert.equal(item.suggestedFilename(), name);
  await item.saveAs(path.join(output, "..", "..", "b04", name));
  return fs.readFile(path.join(output, "..", "..", "b04", name), "utf8");
}
function diagnostics(page, errors) {
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (response) => {
    if (response.url().startsWith(base) && response.status() >= 500) errors.push(response.status() + " " + response.url());
  });
  page.on("console", (e) => {
    if (e.type() === "error" && /Content Security Policy|hydration|xyflow|react flow/i.test(e.text())) errors.push(e.text());
  });
}
async function screens(context, size, errors) {
  const page = await context.newPage();
  diagnostics(page, errors);
  for (const route of routes) {
    await open(page, "/" + route);
    if (route === "trace") {
      if (size === "1440x900") await expect(page.locator(".react-flow__node").first()).toBeVisible();
      else await expect(page.getByLabel("เส้นทางแบบต้นไม้")).toBeVisible();
    }
    const visibleTable = page.getByRole("table").first();
    if (route !== "trace") await expect(visibleTable).toBeVisible();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), Number(size.split("x")[0]), route + " horizontal overflow");
    await page.screenshot({ path: path.join(output, route + "-" + size + ".png"), animations: "disabled" });
    console.log("SCREEN", "/" + route, size);
  }
  await page.close();
}

async function importFlow(page, endpoint, input, payload, evidence, checks = {}) {
  const box = dialog(page);
  await box.getByLabel(input).setInputFiles(payload);
  if (evidence) await box.getByLabel("หลักฐาน SVG หรือ ZIP (ถ้ามี)").setInputFiles(evidence);
  const preview = await onResponse(page, endpoint, "POST", () => button(box, "ตรวจ schema").click());
  assert.equal(preview.valid, checks.valid ?? 1);
  assert.equal(preview.invalid, checks.invalid ?? 0);
  await button(box, "ดูตัวอย่าง").click();
  await expect(box.getByRole("table")).toBeVisible();
  if (preview.invalid > 0) {
    const csv = await download(page, button(box, "ดาวน์โหลดข้อผิดพลาดรายแถว"), "row-errors.csv");
    assert(csv.includes("row,error"));
  }
  await button(box, "ตรวจรายการก่อนนำเข้า").click();
  if (preview.warned) {
    await expect(button(box, "ยืนยันนำเข้า")).toBeDisabled();
    await box.getByLabel("รับทราบคำเตือน").check();
  }
  const result = await onResponse(page, endpoint, "POST", () => button(box, "ยืนยันนำเข้า").click());
  assert.equal(result.inserted, checks.valid ?? 1);
  assert(result.jobId);
  await expect(box.getByText(/นำเข้าแล้ว/)).toBeVisible();
  await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded" }), button(box, "เสร็จสิ้น").click()]);
  return result;
}

async function run() {
  await fs.mkdir(output, { recursive: true });
  await fs.mkdir("_codex_out/b04", { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.WOODSENSE_CHROMIUM });
  let page;
  const errors = [];
  console.log("Chromium", browser.version());
  try {
    const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    page = await desktop.newPage();
    diagnostics(page, errors);
    await signIn(page, "admin");
    if (capture) {
      await screens(desktop, "1440x900", errors);
      const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
        storageState: await desktop.storageState() });
      await screens(mobile, "390x844", errors);
      await mobile.close();
    }

    const options = await get(page, "/api/domain-options?limit=500");
    const season = options.seasons.find((r) => r.code === seasonCode);
    assert(season);
    const scoped = { seasonId: season.id, limit: "500" };
    const quotas = await get(page, query("/api/quota", { ...scoped, eligibility: "ELIGIBLE" }));
    const plots = await get(page, query("/api/plots", scoped));
    const priorYield = await get(page, query("/api/anomalies", { ...scoped, type: "YIELD_MISMATCH" }));
    const priorYieldPlots = new Set(priorYield.items.map((r) => r.plotId));
    const quotasByPlot = new Map(quotas.items.map((r) => [r.plotId, r]));
    const farmers = new Map(options.farmers.map((r) => [r.id, r]));
    const plot = plots.items.find((r) => !priorYieldPlots.has(r.id) && quotasByPlot.get(r.id)?.remainingKg > 500 && options.suppliers.some((s) =>
      s.type === "COLLECTOR" && s.id === farmers.get(r.farmer.id)?.supplierId));
    assert(plot, "Eligible purchase plot with remaining quota");
    const quota = quotasByPlot.get(plot.id);
    const supplierId = farmers.get(plot.farmer.id).supplierId;
    const externalRef = "B04-F3-" + suffix;
    await open(page, query("/transactions", { season: seasonCode }));
    await button(page, "สร้างธุรกรรม").click();
    const form = dialog(page);
    await form.getByLabel("ผู้รับซื้อ", { exact: true }).selectOption(supplierId);
    await form.getByLabel("แปลงต้นทาง", { exact: true }).selectOption(plot.id);
    await form.getByLabel("Ext. Ref", { exact: true }).fill(externalRef);
    await form.getByLabel("เลขที่เอกสาร").fill(externalRef);
    await form.getByLabel("น้ำหนัก (kg)").fill(String(Math.ceil(quota.remainingKg + 240)));
    await expect(form.getByText(/ยอดจะเกินเพดานผลผลิต/)).toBeVisible();
    await expect(button(form, "บันทึกธุรกรรม")).toBeDisabled();
    await form.getByLabel("รับทราบคำเตือน").check();
    const created = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/transactions" && r.request().method() === "POST");
    await button(form, "บันทึกธุรกรรม").click();
    assert.equal((await created).status(), 201);
    await page.waitForURL((url) => url.searchParams.has("txn"));
    const transaction = await get(page, "/api/transactions/" + new URL(page.url()).searchParams.get("txn"));
    assert.equal(transaction.externalRef, externalRef);
    await expect(dialog(page).getByText("Document hash")).toBeVisible();
    await expect(dialog(page).locator("code").first()).toHaveText(transaction.documentHash);
    await open(page, query("/quota", { season: seasonCode, filter: "over", q: plot.code }));
    const meter = page.locator('.quota-meter[data-tone="red"]');
    await expect(meter).toBeVisible();
    assert(parseFloat(await meter.innerText()) > 100);
    await link(page, "เกินเพดาน").click();
    const overCase = page.getByRole("row").filter({ hasText: "WEIGHT_OVER_CAP" });
    await expect(overCase).toBeVisible();
    await overCase.getByRole("link", { name: "ยอดขายเกินเพดาน", exact: true }).click();
    await expect(dialog(page).getByText("WEIGHT_OVER_CAP", { exact: true })).toBeVisible();
    await expect(link(dialog(page), "เปิดโควตาแปลง")).toBeVisible();
    console.log("FLOW F3 acknowledged quota warning, red utilisation above 100%, linked YIELD_MISMATCH");

    await button(dialog(page), "สร้างการตรวจสอบ").click();
    await dialog(page).getByLabel("เหตุผล").fill("Browser verification of the yield evidence");
    const caseId = new URL(page.url()).searchParams.get("case");
    await onReload(page, "/api/anomalies/" + caseId, "PATCH", () => button(dialog(page), "ยืนยันสร้างการตรวจสอบ").click());
    await expect(link(dialog(page), "เปิดการตรวจสอบ →")).toBeVisible();
    await button(dialog(page), "ปิดเป็น false positive").click();
    await dialog(page).getByLabel("เหตุผล").fill("Synthetic browser verification case");
    await onReload(page, "/api/anomalies/" + caseId, "PATCH", () => button(dialog(page), "ยืนยันปิดเป็น false positive").click());
    await expect(dialog(page).getByText("ยืนยันว่าไม่ผิดปกติ", { exact: true })).toBeVisible();
    await open(page, query("/transactions", { season: seasonCode, txn: transaction.id }));
    for (const [action, weight] of [["คืนสินค้า", "10"], ["ปรับยอด", "-5"], ["ยกเลิกธุรกรรม", undefined]]) {
      await button(dialog(page), action).click();
      if (weight) await dialog(page).locator('input[name="weight"]').fill(weight);
      await dialog(page).getByLabel("เหตุผล", { exact: true }).fill("Browser verification " + action);
      await onReload(page, "/api/transactions/" + transaction.id + "/corrections", "POST",
        () => button(dialog(page), "ยืนยัน" + action).click(), 201);
    }
    await expect(dialog(page).getByText("ยกเลิกแล้ว", { exact: true })).toBeVisible();
    const corrected = await get(page, "/api/transactions/" + transaction.id);
    assert.equal(corrected.weightKg, transaction.weightKg);
    assert.equal(corrected.history.length, 3);
    console.log("P4 correction chain preserves original weight; P7 investigation and false-positive state persisted");

    await open(page, query("/transactions", { season: seasonCode }));
    const prefix = "B04-F4-" + suffix;
    const col = ["type", "seasonId", "supplierId", "occurredAt", "weightKg", "externalRef", "sourcePlotId", "documentNumber"];
    const row = (ref, weight = 7) => ["PURCHASE", season.id, supplierId, date(season.startsOn), weight, ref, plot.id, prefix];
    const csv = Papa.unparse({ fields: col, data: [row(prefix + "-A"), row(prefix + "-B"), row(prefix + "-C"), row(prefix + "-ERROR", "oops")] });
    await button(page, "นำเข้า CSV").click();
    await importFlow(page, "/api/transactions/import", "ไฟล์ CSV", file("duplicate.csv", csv), null, { valid: 3, invalid: 1 });
    await page.getByLabel("ค้นหาธุรกรรม").fill(prefix);
    await button(page, "ใช้ตัวกรอง").click();
    const duplicateRow = page.getByRole("row").filter({ hasText: prefix + "-B" });
    await expect(duplicateRow.getByText("อาจซ้ำ", { exact: true })).toBeVisible();
    const exported = await download(page, link(page, "Export CSV"), "transactions.csv");
    assert(exported.includes(prefix + "-B") && exported.includes("SUSPECTED_DUPLICATE"));
    const anomalies = await get(page, query("/api/anomalies", { ...scoped, type: "DUPLICATE_TRANSACTION" }));
    const duplicates = await get(page, query("/api/transactions", { q: prefix, status: "SUSPECTED_DUPLICATE" }));
    const duplicate = duplicates.items.find((r) => r.externalRef === prefix + "-B");
    const distinct = duplicates.items.find((r) => r.externalRef === prefix + "-C");
    assert(duplicate && distinct);
    const duplicateCase = anomalies.items.find((r) => r.relatedEntities.transactionIds.includes(duplicate.id));
    assert(duplicateCase);
    await duplicateRow.getByRole("link").first().click();
    await expect(dialog(page).getByText("ลายนิ้วมือเอกสารตรงกัน")).toBeVisible();
    await expect(button(dialog(page), "ยืนยันว่าไม่ซ้ำ")).toBeVisible();
    await button(dialog(page), "ทำเครื่องหมายซ้ำ").click();
    await dialog(page).getByLabel("เหตุผล", { exact: true }).fill("Same document number on both CSV rows");
    await onReload(page, "/api/transactions/" + duplicate.id + "/duplicate", "POST", () =>
      button(dialog(page), "ยืนยันทำเครื่องหมายซ้ำ").click());
    await expect(dialog(page).getByText("ยืนยันรายการซ้ำ", { exact: true })).toBeVisible();
    await open(page, query("/transactions", { season: seasonCode, txn: distinct.id }));
    await button(dialog(page), "ยืนยันว่าไม่ซ้ำ").click();
    await dialog(page).getByLabel("เหตุผล", { exact: true }).fill("Separate shipment confirmed by a reviewer");
    await onReload(page, "/api/transactions/" + distinct.id + "/duplicate", "POST", () =>
      button(dialog(page), "ยืนยันผลตรวจ").click());
    await expect(dialog(page).getByText("บันทึกแล้ว", { exact: true }).first()).toBeVisible();
    await open(page, query("/anomalies", { season: seasonCode, type: "DUPLICATE_TRANSACTION", case: duplicateCase.id }));
    await expect(dialog(page).getByText(duplicateCase.reasonCode, { exact: true })).toBeVisible();
    await expect(link(dialog(page), "เปิดธุรกรรม").first()).toBeVisible();
    await open(page, query("/anomalies", { season: seasonCode, type: "IDENTITY_GPS_ANOMALY" }));
    await expect(page.getByText("EXPERIMENTAL", { exact: true }).first()).toBeVisible();
    console.log("FLOW F4 duplicate CSV hash, invalid row download, CSV export, linked duplicate case and reviewer action");

    await open(page, query("/quota", { season: seasonCode }));
    await link(page, "Mass balance").click();
    await expect(page.getByRole("img", { name: /กราฟแท่ง/ })).toBeVisible();
    for (const level of ["PLOT", "SUPPLIER", "LOT", "SEASON"]) {
      await page.getByLabel("ระดับบัญชี").selectOption(level);
      await button(page, "ใช้ตัวกรอง").click();
      await page.waitForURL((url) => url.searchParams.get("level") === level);
      await expect(page.getByRole("table", { name: "สมดุลมวล", exact: true })).toBeVisible();
    }
    await open(page, query("/quota", { season: seasonCode, tab: "balance", level: "LOT" }));
    const firstLot = page.getByRole("table", { name: "สมดุลมวล", exact: true }).getByRole("link").first();
    await firstLot.click();
    await expect(dialog(page).getByRole("table", { name: "รายการเคลื่อนไหวสต็อก" })).toBeVisible();
    await open(page, query("/quota", { season: seasonCode, tab: "alerts" }));
    await expect(page.getByRole("table", { name: "แจ้งเตือนโควตาและสมดุลมวล" }).getByRole("link").first()).toBeVisible();

    const intakes = await get(page, query("/api/trace/search", { ...scoped, kindFilter: "INTAKE" }));
    let known;
    let broken;
    for (const item of intakes.items) {
      const graph = await get(page, query("/api/trace", { kind: "INTAKE", id: item.id, seasonId: season.id }));
      if (!known && graph.attribution.some((r) => r.plotId && r.kg > 0)) known = { item, graph };
      if (!broken && graph.nodes.some((r) => r.kind === "UNKNOWN") && graph.edges.some((r) => r.broken)) broken = { item, graph };
      if (known && broken) break;
    }
    assert(known && broken, "Seed supports both known and broken factory traces");
    await open(page, "/trace");
    await page.getByLabel("ค้นหาเส้นทาง").fill(known.item.code);
    await page.getByLabel("ประเภทข้อมูล").selectOption("INTAKE");
    await button(page.locator("main"), "ค้นหา").click();
    await link(page, known.item.code).click();
    await expect(page.locator(".react-flow__node").first()).toBeVisible();
    const source = known.graph.attribution.find((r) => r.plotId);
    const attribution = page.getByRole("table", { name: "น้ำหนักและสัดส่วนรายแปลง" }).getByRole("row")
      .filter({ hasText: known.graph.plotCodes[source.plotId] });
    await expect(attribution.getByText(quantity(source.kg), { exact: true })).toBeVisible();
    await expect(attribution.getByText(percent(source.sharePct), { exact: true })).toBeVisible();
    await open(page, query("/trace", { season: seasonCode, kind: "INTAKE", id: broken.item.id }));
    await expect(page.locator('.react-flow__node [data-broken="true"]').first()).toBeVisible();
    assert(await page.locator('.react-flow__edge-path[style*="stroke-dasharray"]').count() > 0);
    await link(page, "ดูแบบต้นไม้").click();
    await expect(page.getByLabel("เส้นทางแบบต้นไม้").getByText(/เส้นทางขาดหาย/).first()).toBeVisible();
    await open(page, query("/trace", { season: seasonCode, kind: "PLOT", id: source.plotId, view: "tree" }));
    await expect(page.getByRole("heading", { name: "เส้นทางไปปลายทาง" })).toBeVisible();
    console.log("FLOW F7 intake backward attribution (kg and %), unknown dashed node, tree and plot-forward trace");

    await open(page, query("/data", { season: seasonCode }));
    for (const [tab, label] of Object.entries({
      plots: "แปลง", suppliers: "ผู้ค้า", vehicles: "รถขนส่ง", seasons: "ฤดูกาล", transactions: "ธุรกรรม", lots: "ล็อต", intakes: "รับเข้าโรงงาน", imports: "ประวัติการนำเข้า",
    })) {
      await page.getByRole("navigation", { name: "ชุดข้อมูล" }).getByRole("link", { name: label, exact: true }).click();
      await page.waitForURL((url) => url.searchParams.get("tab") === tab);
      await expect(page.getByRole("table", { name: label, exact: true })).toBeVisible();
    }
    await open(page, query("/data", { season: seasonCode, tab: "farmers" }));
    await button(page, "เพิ่ม").click();
    const farmerCode = "B04-FARM-" + suffix;
    await dialog(page).getByLabel("รหัส", { exact: true }).fill(farmerCode);
    await dialog(page).getByLabel("ชื่อ", { exact: true }).fill("Browser sample");
    await dialog(page).getByLabel("ผู้ค้า", { exact: true }).selectOption(supplierId);
    const farmer = await onResponse(page, "/api/data/farmers", "POST", () => button(dialog(page), "บันทึก").click(), 201);
    const template = await download(page, button(page, "ดาวน์โหลดเทมเพลต"), "farmers-template.csv");
    assert(template.includes("code,name,supplierId,phone"));
    await button(page, "นำเข้า").click();
    await importFlow(page, "/api/data/farmers/import", "ไฟล์ CSV", file("farmers.csv",
      "name,code,supplierId\r\nBrowser imported," + farmerCode + "-CSV," + supplierId + "\r\nMissing code,," + supplierId), null, { valid: 1, invalid: 1 });
    await open(page, query("/data", { season: seasonCode, tab: "plots" }));
    await button(page, "นำเข้า").click();
    const geometry = { type: "Polygon", coordinates: [[[101, 18.2], [101.001, 18.2], [101.001, 18.201], [101, 18.201], [101, 18.2]]] };
    await importFlow(page, "/api/plots/import", "ไฟล์ GeoJSON", file("plots.geojson", JSON.stringify({
      type: "FeatureCollection", features: [{ type: "Feature", properties: { farmerId: farmer.id, district: "Nan" }, geometry }],
    }), "application/geo+json"));

    const predictions = JSON.parse(await fs.readFile("fixtures/forestix/predictions.json", "utf8"));
    const prediction = predictions[0];
    const evidenceName = path.basename(prediction.evidence_svg);
    const svg = await fs.readFile(path.join("fixtures/forestix/evidence", evidenceName), "utf8");
    const matching = (await get(page, query("/api/plots", { q: prediction.plot_id }))).items[0];
    assert(matching);
    const before = await get(page, "/api/plots/" + matching.id);
    await button(page, "นำเข้าผล Forestix").click();
    await importFlow(page, "/api/data/forestix", "ไฟล์ predictions.json / CSV",
      file("predictions.json", JSON.stringify([prediction]), "application/json"),
      file("evidence.zip", zipSync({ [evidenceName]: strToU8(svg) }), "application/zip"));
    await button(page, "นำเข้าผล Forestix").click();
    await importFlow(page, "/api/data/forestix", "ไฟล์ predictions.json / CSV", file("predictions.csv", Papa.unparse([prediction])),
      file(evidenceName, svg, "image/svg+xml"));
    const after = await get(page, "/api/plots/" + matching.id);
    assert.equal(after.models.length, before.models.length + 2);
    assert.deepEqual(after.decisions, before.decisions);
    assert.equal(after.models[0].adapterMode, "OFFLINE");
    assert.equal(after.models[0].provenance, "USER");
    assert(after.models[0].evidenceId);
    const servedEvidence = await page.request.get(base + "/api/evidence/" + after.models[0].evidenceId);
    assert.equal(servedEvidence.status(), 200);
    assert.match(servedEvidence.headers()["content-type"], /image\/svg\+xml/);
    const analysis = await mutate(page, "POST", "/api/jobs", { plotId: matching.id });
    assert.equal(analysis.status(), 202);
    const { job } = await analysis.json();
    await expect.poll(async () => (await get(page, "/api/jobs/" + job.id)).job.state).toBe("COMPLETED");
    const replayed = (await get(page, "/api/plots/" + matching.id)).models[0];
    assert.equal(replayed.evidenceId, after.models[0].evidenceId);
    assert.equal(replayed.provenance, "USER");
    assert.equal((await mutate(page, "POST", "/api/transactions/import",
      { filename: "large.csv", csv: "x".repeat(4_000_001), mode: "preview" })).status(), 413);
    console.log("P9 all entity tabs, add farmer, remapped headers, row errors, GeoJSON, append-only Forestix JSON/ZIP and CSV/SVG; 4 MB enforced");

    for (const role of ["viewer", "reviewer", "factory", "collector", "aggregator", "compliance-officer"]) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const tab = await context.newPage();
      diagnostics(tab, errors);
      await signIn(tab, role);
      await open(tab, query("/transactions", { season: seasonCode }));
      const canWrite = !["viewer", "reviewer"].includes(role);
      await expect(button(tab, "สร้างธุรกรรม")).toHaveCount(canWrite ? 1 : 0);
      if (!canWrite) assert.equal((await mutate(tab, "POST", "/api/transactions", {})).status(), 403);
      if (role === "factory") {
        await button(tab, "สร้างธุรกรรม").click();
        assert.deepEqual(await dialog(tab).locator('select[name="type"] option').evaluateAll((opts) => opts.map((o) => o.value)), ["INTAKE"]);
        assert.equal((await mutate(tab, "POST", "/api/transactions", {
          type: "PURCHASE", seasonId: season.id, supplierId, sourcePlotId: plot.id, occurredAt: date(season.startsOn), weightKg: 1,
        })).status(), 403);
      }
      if (["collector", "aggregator"].includes(role)) {
        const listed = await get(tab, query("/api/transactions", scoped));
        assert(listed.total < 400);
        const visible = new Set((await get(tab, "/api/domain-options?limit=500")).suppliers.map((r) => r.id));
        assert(listed.items.every((r) => visible.has(r.supplierId)));
        const foreign = (await get(page, query("/api/transactions", scoped))).items.find((r) => !visible.has(r.supplierId));
        assert(foreign);
        assert.equal((await tab.request.get(base + "/api/transactions/" + foreign.id)).status(), 404);
      }
      await open(tab, query("/anomalies", { season: seasonCode }));
      const canReview = ["reviewer", "compliance-officer"].includes(role);
      await expect(button(tab, "รันการตรวจจับ")).toHaveCount(canReview ? 1 : 0);
      if (!canReview) assert.equal((await mutate(tab, "PATCH", "/api/anomalies/" + caseId, {})).status(), 403);
      await open(tab, query("/data", { season: seasonCode }));
      await expect(button(tab, "นำเข้าผล Forestix")).toHaveCount(role === "compliance-officer" ? 1 : 0);
      if (role !== "compliance-officer") assert.equal((await mutate(tab, "POST", "/api/data/farmers", {})).status(), 403);
      await context.close();
    }
    assert.deepEqual(errors, [], "browser uncaught errors, app 5xx, hydration and CSP");
    console.log("RBAC all seven demo roles; UI controls, scoped reads and server write denials");
    console.log("PASS B-04 browser verification");
  } catch (error) {
    if (page) console.error("Failed on", page.url());
    await page?.screenshot({ path: "_codex_out/b04/failure.png", animations: "disabled" }).catch(() => undefined);
    throw error;
  } finally { await browser.close(); }
}

run().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exitCode = 1;
});
