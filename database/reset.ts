import { mkdir, mkdtemp, realpath, rename } from "node:fs/promises";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { createDatabase, repoRoot } from "../apps/web/src/server/db/client";
import { migrateDatabase } from "./migrate";

export async function resetLocalDatabase() {
  if (process.env.DATABASE_URL?.trim()) throw new Error("db:reset only supports the local PGlite database");
  const root = await realpath(repoRoot);
  const local = path.join(root, ".data");
  const target = path.resolve(root, process.env.PGLITE_DATA_DIR?.trim() || ".data/pglite");
  if (path.dirname(target) !== local) throw new Error("db:reset requires a database directly inside this worktree's .data directory");
  await mkdir(local, { recursive: true });
  if (await realpath(local) !== local) throw new Error("db:reset cannot use a linked .data directory");

  const staged = await mkdtemp(path.join(local, "pglite-reset-"));
  const db = createDatabase({ url: "", dataDir: staged });
  try {
    await migrateDatabase(db);
  } finally {
    await db.close();
  }

  const backup = target + ".backup-" + path.basename(staged).slice("pglite-reset-".length);
  let backedUp = false;
  try {
    const resolved = await realpath(target);
    if (resolved !== target) throw new Error("db:reset cannot use a linked database directory");
    await rename(target, backup);
    backedUp = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  try {
    await rename(staged, target);
  } catch (error) {
    if (backedUp) await rename(backup, target);
    throw error;
  }
  console.log("Local PGlite migrations applied." + (backedUp ? " Previous database saved in .data/" + path.basename(backup) : ""));
}

if (process.argv[1] && path.basename(process.argv[1]) === "reset.ts") {
  loadEnvConfig(path.join(repoRoot, "apps", "web"), true);
  resetLocalDatabase().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message.split("\n")[0] : "Local database reset failed");
    process.exitCode = 1;
  });
}
