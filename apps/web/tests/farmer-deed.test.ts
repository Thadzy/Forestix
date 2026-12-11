import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { requestUser } from "@/server/auth/request";
import type { SessionUser } from "@/server/auth/access";
import { createDatabase } from "@/server/db/client";
import { auditLogs, farmers, organizations, plots, roles, userRoles, users } from "@/server/db/schema";
import { farmerPlot, farmerPlots } from "@/server/farm/read";
import { listLandDocuments } from "@/server/land-documents/service";
import { POST } from "../app/api/land-documents/route";
import { GET, PATCH } from "../app/api/land-documents/[id]/route";
import { migrateDatabase } from "../../../database/migrate";

vi.mock("@/server/auth/request", () => ({ requestUser: vi.fn() }));
vi.mock("@/server/db/client", async (original) => ({
  ...await original<typeof import("@/server/db/client")>(), database: () => db,
}));

const connection = createDatabase({ url: "", dataDir: "memory://" });
const { db } = connection;
const owned = { organizationId: randomUUID(), provenance: "SYNTHETIC" as const };
const first = randomUUID();
const second = randomUUID();
const foreign = randomUUID();
const actor = (role: SessionUser["roles"][number], farmerId: string | null = null): SessionUser => ({
  id: randomUUID(), organizationId: owned.organizationId, roles: [role], name: role,
  sessionId: randomUUID(), supplierId: null, farmerId,
});
const officer = actor("OFFICER");
const admin = actor("ADMIN");
const monitor = actor("MONITOR");
const farmer = actor("FARMER", first);
const anotherFarmer = actor("FARMER", second);
const ownPlot = randomUUID();
const otherPlot = randomUUID();
const path = "http://localhost:3100/api/land-documents";
function blankPdf() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] /Resources << >> >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  return Buffer.from(`${body}xref\n0 4\n0000000000 65535 f \n${offsets.join("")}` +
    `trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`);
}
const pdf = blankPdf();

beforeAll(async () => {
  await migrateDatabase(connection);
  await db.insert(organizations).values([
    { id: owned.organizationId, slug: "title-test", name: "Title test", provenance: owned.provenance },
    { id: foreign, slug: "title-other", name: "Other org", provenance: owned.provenance },
  ]);
  await db.insert(farmers).values([
    { ...owned, id: first, code: "F1", name: "First farmer" },
    { ...owned, id: second, code: "F2", name: "Second farmer" },
    { ...owned, organizationId: foreign, id: foreign, code: "F1", name: "Foreign farmer" },
  ]);
  await db.insert(roles).values({ code: "FARMER", provenance: owned.provenance }).onConflictDoNothing();
  await db.insert(users).values([officer, admin, monitor, farmer, anotherFarmer].map(({ id, name, farmerId }) => ({
    ...owned, id, name, farmerId, email: `${id}@example.test`, passwordHash: "fixture",
  })));
  await db.insert(userRoles).values([farmer, anotherFarmer].map(({ id }) => ({ ...owned, userId: id, role: "FARMER" as const })));
  await db.insert(plots).values([
    { id: ownPlot, farmerId: first, code: "OWN", organizationId: owned.organizationId },
    { id: otherPlot, farmerId: second, code: "OTHER", organizationId: owned.organizationId },
    { id: foreign, farmerId: foreign, code: "FOREIGN", organizationId: foreign },
  ].map((plot): typeof plots.$inferInsert => ({
    ...owned, ...plot, district: "นาน้อย", areaRai: "2", minLng: "100", minLat: "18", maxLng: "101", maxLat: "19",
    geometry: { type: "Polygon", coordinates: [[[100, 18], [101, 18], [101, 19], [100, 18]]] },
  })));
});
afterAll(() => connection.close());

function upload(actor: SessionUser, plotId: string, bytes: Buffer, type: string, filename: string) {
  vi.mocked(requestUser).mockResolvedValue(actor);
  const body = new FormData();
  body.set("plotId", plotId);
  body.set("docType", "CHANOTE");
  body.set("docNumber", "123/4");
  body.set("file", new File([new Uint8Array(bytes)], filename, { type }));
  return POST(new Request(path, { method: "POST", body }));
}

function file(actor: SessionUser, id: string, query = "") {
  vi.mocked(requestUser).mockResolvedValue(actor);
  return GET(new Request(`${path}/${id}${query}`), { params: Promise.resolve({ id }) });
}

function decision(actor: SessionUser, id: string, status: string, reviewNote?: string) {
  vi.mocked(requestUser).mockResolvedValue(actor);
  const request = new Request(`${path}/${id}`, {
    method: "PATCH", body: JSON.stringify({ status, reviewNote }), headers: { "Content-Type": "application/json" },
  });
  return PATCH(request, { params: Promise.resolve({ id }) });
}

it("requires a same-organization link when assigning FARMER or changing their link", async () => {
  await expect(db.update(users).set({ farmerId: foreign }).where(eq(users.id, farmer.id))).rejects.toThrow();
  await expect(db.update(users).set({ farmerId: null }).where(eq(users.id, farmer.id))).rejects.toThrow();
  await expect(db.insert(userRoles).values({ ...owned, userId: officer.id, role: "FARMER" })).rejects.toThrow();
});

it("scopes the farm list and detail to the session's organization and farmer", async () => {
  expect((await farmerPlots(db, farmer)).map(({ id }) => id)).toEqual([ownPlot]);
  expect((await farmerPlots(db, anotherFarmer)).map(({ id }) => id)).toEqual([otherPlot]);
  expect(await farmerPlot(db, farmer, ownPlot)).toMatchObject({ id: ownPlot, areaRai: "2.000", geometry: { type: "Polygon" } });
  expect(await farmerPlot(db, farmer, otherPlot)).toBeUndefined();
  expect(await farmerPlot(db, farmer, foreign)).toBeUndefined();
  await expect(farmerPlots(db, officer)).rejects.toMatchObject({ status: 403 });
  await expect(farmerPlots(db, { ...farmer, farmerId: null })).rejects.toMatchObject({ status: 403 });
});

it("accepts a PDF and a decoded JPG, with access scoped on both metadata and file reads", async () => {
  const response = await upload(officer, ownPlot, pdf, "application/pdf", "โฉนด.pdf");
  expect(response.status).toBe(201);
  const { id } = await response.json();
  const jpeg = await sharp({ create: { width: 2, height: 2, channels: 3, background: "white" } })
    .withMetadata().jpeg().toBuffer();
  expect((await sharp(jpeg).metadata()).exif).toBeDefined();
  const image = await upload(admin, otherPlot, jpeg, "image/jpeg", "deed.jpg");
  expect(image.status).toBe(201);
  const { id: imageId } = await image.json();

  const responseFile = await file(farmer, id, "?download=1");
  expect(responseFile.status).toBe(200);
  expect(responseFile.headers.get("content-disposition")).toMatch(/^attachment;.*filename\*=UTF-8''/);
  expect(responseFile.headers.get("cache-control")).toBe("private, no-store");
  expect(Buffer.from(await responseFile.arrayBuffer())).toEqual(pdf);
  expect((await file(anotherFarmer, id)).status).toBe(404);
  expect((await file(farmer, imageId)).status).toBe(404);
  expect((await file({ ...officer, organizationId: foreign }, id)).status).toBe(404);
  expect((await file(monitor, id)).status).toBe(200);
  const storedImage = await file(anotherFarmer, imageId);
  expect(storedImage.headers.get("content-type")).toBe("image/jpeg");
  expect((await sharp(Buffer.from(await storedImage.arrayBuffer())).metadata()).exif).toBeUndefined();

  const [document] = await listLandDocuments(db, farmer, ownPlot);
  expect(document).toEqual({ id, docType: "CHANOTE", docNumber: "123/4", status: "PENDING" });
  expect(await listLandDocuments(db, officer, ownPlot)).toEqual(expect.arrayContaining([
    expect.objectContaining({ id, createdByName: officer.name, createdAt: expect.any(Date) }),
  ]));
  expect(await listLandDocuments(db, farmer, otherPlot)).toEqual([]);
  expect(await listLandDocuments(db, farmer, foreign)).toEqual([]);
});

it("rejects fake PDFs, oversized uploads, corrupt JPGs, and writes by read-only accounts", async () => {
  expect((await upload(officer, ownPlot, Buffer.from("fake"), "application/pdf", "bad.pdf")).status).toBe(415);
  expect((await upload(officer, ownPlot, Buffer.alloc(4_000_001), "application/pdf", "large.pdf")).status).toBe(413);
  expect((await upload(officer, ownPlot, Buffer.from([255, 216, 255]), "image/jpeg", "bad.jpg")).status).toBe(415);
  expect((await upload(officer, foreign, pdf, "application/pdf", "title.pdf")).status).toBe(404);
  for (const reader of [monitor, farmer, { ...farmer, roles: ["FARMER", "ADMIN"] as const }]) {
    expect((await upload({ ...reader, roles: [...reader.roles] }, ownPlot, pdf, "application/pdf", "title.pdf")).status).toBe(403);
  }
});

it("allows one decision per document and appends an audit event for each successful change", async () => {
  const create = async () => (await (await upload(officer, ownPlot, pdf, "application/pdf", "title.pdf")).json()).id as string;
  const verified = await create();
  const rejected = await create();
  expect((await decision(farmer, verified, "VERIFIED")).status).toBe(403);
  expect((await decision(monitor, verified, "VERIFIED")).status).toBe(403);
  expect((await decision({ ...officer, organizationId: foreign }, verified, "VERIFIED")).status).toBe(404);
  expect((await decision(admin, rejected, "REJECTED", "  ")).status).toBe(400);
  expect((await decision(officer, verified, "VERIFIED")).status).toBe(200);
  expect((await decision(admin, verified, "REJECTED", "ภาพไม่ชัด")).status).toBe(409);
  expect((await decision(admin, rejected, "REJECTED", "ภาพไม่ชัด")).status).toBe(200);
  const rows = await db.select().from(auditLogs).where(eq(auditLogs.entity, "land_documents"));
  const forDocument = (id: string) => rows.filter(({ entityId }) => entityId === id);
  expect(forDocument(verified).map(({ action }) => action).sort()).toEqual(["CREATE_LAND_DOCUMENT", "VERIFY_LAND_DOCUMENT"]);
  expect(forDocument(rejected).map(({ action }) => action).sort()).toEqual(["CREATE_LAND_DOCUMENT", "REJECT_LAND_DOCUMENT"]);
  expect(forDocument(rejected).find(({ action }) => action === "REJECT_LAND_DOCUMENT")).toMatchObject({
    actorId: admin.id, before: { status: "PENDING" }, after: { status: "REJECTED", reviewNote: "ภาพไม่ชัด", reviewedBy: admin.id },
  });
});
