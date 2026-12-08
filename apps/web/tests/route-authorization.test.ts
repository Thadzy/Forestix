import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { requestUser } from "@/server/auth/request";
import { createDatabase } from "@/server/db/client";
import { roleCodes } from "@/shared/domain";
import type { SessionUser } from "@/server/auth/access";
import * as anomaly from "../app/api/anomalies/[id]/route";
import * as detection from "../app/api/anomalies/run/route";
import * as data from "../app/api/data/[entity]/route";
import * as dataImport from "../app/api/data/[entity]/import/route";
import * as forestix from "../app/api/data/forestix/route";
import * as health from "../app/api/health/route";
import * as job from "../app/api/jobs/[id]/route";
import * as tick from "../app/api/jobs/tick/route";
import * as jobs from "../app/api/jobs/route";
import * as ledger from "../app/api/ledger/route";
import * as lots from "../app/api/lots/route";
import * as plot from "../app/api/plots/[id]/route";
import * as plots from "../app/api/plots/route";
import * as plotImport from "../app/api/plots/import/route";
import * as overlap from "../app/api/plots/overlap/route";
import * as review from "../app/api/plots/review/route";
import * as adjustments from "../app/api/transactions/[id]/approve/route";
import * as corrections from "../app/api/transactions/[id]/corrections/route";
import * as duplicate from "../app/api/transactions/[id]/duplicate/route";
import * as transactions from "../app/api/transactions/route";
import * as txnImport from "../app/api/transactions/import/route";
import * as txnPreview from "../app/api/transactions/preview/route";
import * as validation from "../app/api/validation/route";
import * as reviewCase from "../app/api/review/[id]/route";
import * as fieldVisit from "../app/api/review/[id]/visits/route";
import * as feedback from "../app/api/review/feedback/route";
import * as policy from "../app/api/settings/policy/route";
import { migrateDatabase } from "../../../database/migrate";

vi.mock("@/server/auth/request", () => ({ requestUser: vi.fn() }));
vi.mock("@/server/db/client", async (original) => ({
  ...await original<typeof import("@/server/db/client")>(),
  database: () => connection.db,
}));

const connection = createDatabase({ url: "", dataDir: "memory://" });
const ctx = { params: Promise.resolve({ id: "invalid", entity: "suppliers" }) };
const origin = "http://localhost:3100";
const routes = [
  ["PATCH", "/api/anomalies/id", anomaly.PATCH],
  ["POST", "/api/anomalies/run", detection.POST],
  ["POST", "/api/data/suppliers", data.POST],
  ["POST", "/api/data/suppliers/import", dataImport.POST],
  ["POST", "/api/data/forestix", forestix.POST],
  ["DELETE", "/api/jobs/id", job.DELETE],
  ["POST", "/api/jobs", jobs.POST],
  ["PATCH", "/api/ledger", ledger.PATCH],
  ["POST", "/api/ledger", ledger.POST],
  ["POST", "/api/lots", lots.POST],
  ["PATCH", "/api/plots/id", plot.PATCH],
  ["POST", "/api/plots", plots.POST],
  ["POST", "/api/plots/import", plotImport.POST],
  ["POST", "/api/plots/overlap", overlap.POST],
  ["POST", "/api/plots/review", review.POST],
  ["POST", "/api/transactions/id/approve", adjustments.POST],
  ["POST", "/api/transactions/id/corrections", corrections.POST],
  ["POST", "/api/transactions/id/duplicate", duplicate.POST],
  ["POST", "/api/transactions", transactions.POST],
  ["POST", "/api/transactions/import", txnImport.POST],
  ["POST", "/api/transactions/preview", txnPreview.POST],
  ["POST", "/api/validation", validation.POST],
  ["PATCH", "/api/review/id", reviewCase.PATCH],
  ["POST", "/api/review/id", reviewCase.POST],
  ["POST", "/api/review/id/visits", fieldVisit.POST],
  ["POST", "/api/settings/policy", policy.POST],
] as const;

afterEach(() => vi.unstubAllEnvs());
afterAll(() => connection.close());

describe("deployment routes", () => {
  beforeAll(() => migrateDatabase(connection));

  it.each([["GET", tick.GET], ["POST", tick.POST]] as const)("requires the cron bearer on %s", async (method, handler) => {
    vi.stubEnv("CRON_SECRET", "cron-test-secret");
    const request = (authorization?: string) => new Request(origin + "/api/jobs/tick", {
      method, headers: authorization ? { authorization } : undefined,
    });
    expect((await handler(request())).status).toBe(401);
    expect((await handler(request("Bearer wrong-secret"))).status).toBe(401);
    const response = await handler(request("Bearer cron-test-secret"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ evaluated: 0 });
  });

  it("reports the build version regardless of runtime release variables", async () => {
    vi.stubEnv("FORESTIX_MODE", "MOCK");
    vi.stubEnv("WOODSENSE_VERSION", "fedcba9");
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "0123456789abcdef");
    vi.stubEnv("APP_RELEASE_SHA", "abcdef0123456789");
    expect(await (await health.GET()).json()).toMatchObject({ db: "ok", version: "fedcba9" });
    vi.stubEnv("WOODSENSE_VERSION", undefined);
    expect(await (await health.GET()).json()).toMatchObject({ version: "unavailable" });
  });
});

describe.each(roleCodes)("%s route permissions", (role) => {
  it.each(routes)("%s %s applies authorization before processing", async (method, path, handler) => {
    const actor: SessionUser = { id: `test-${role}`, organizationId: "test", name: role, supplierId: null, roles: [role], sessionId: "" };
    vi.stubEnv("APP_BASE_URL", origin);
    vi.mocked(requestUser).mockResolvedValue(actor);
    const response = await handler(new Request(origin + path, {
      method, headers: { origin, "content-type": "application/json" },
      body: '{',
    }), ctx);
    const denied = role === "MONITOR" || (path === "/api/validation" || path === "/api/settings/policy") && role !== "ADMIN";
    expect(response.status).toBe(denied ? 403 : path === "/api/data/forestix" || path.endsWith("/visits") ? 415 : 400);
  });
});

it("MONITOR cannot export the organization model feedback", async () => {
  vi.mocked(requestUser).mockResolvedValue({ id: "monitor", organizationId: "test", name: "Monitor",
    supplierId: null, roles: ["MONITOR"], sessionId: "" });
  expect((await feedback.GET()).status).toBe(403);
});
