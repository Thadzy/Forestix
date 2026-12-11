import { sql } from "drizzle-orm";
import { database } from "@/server/db/client";
import { configuredMode, getAdapter } from "@/server/forestix/adapters";

export const dynamic = "force-dynamic";

async function adapterHealth() {
  let mode: string = "INVALID";
  try {
    const selected = configuredMode();
    mode = selected;
    return { mode, health: await getAdapter(selected).health() };
  } catch {
    return { mode, health: { ok: false, detail: "Adapter health unavailable" } };
  }
}

export async function GET() {
  const [db, adapter] = await Promise.all([
    Promise.resolve().then(async () => { await database().execute(sql`select 1`); }).then(() => "ok", () => "error"),
    adapterHealth(),
  ]);
  const status = db === "error" ? "error" : adapter.health.ok ? "ok" : "degraded";
  const version = process.env.WOODSENSE_VERSION ?? "unavailable";
  return Response.json({ status, db, adapter, version, time: new Date().toISOString() }, {
    status: db === "ok" ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
