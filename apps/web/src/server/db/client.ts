import path from "node:path";
import { mkdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as embeddedDrizzle } from "drizzle-orm/pglite";
import { drizzle as postgresDrizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export const repoRoot = path.resolve(process.cwd(), ...(path.basename(process.cwd()) === "web" ? ["../.."] : []));

export function createDatabase(options: { url?: string; dataDir?: string } = {}) {
  const url = options.url ?? process.env.DATABASE_URL?.trim();
  const config = { schema, casing: "snake_case" } as const;
  if (url) {
    const pool = new Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 5_000 });
    return { kind: "postgres" as const, db: postgresDrizzle(pool, config), close: () => pool.end() };
  }
  const dataDir = options.dataDir ?? path.resolve(repoRoot, process.env.PGLITE_DATA_DIR?.trim() || ".data/pglite");
  if (dataDir !== "memory://") mkdirSync(dataDir, { recursive: true });
  const client = new PGlite(dataDir);
  return { kind: "pglite" as const, db: embeddedDrizzle(client, config), close: () => client.close() };
}

export type Connection = ReturnType<typeof createDatabase>;
export type Database = Connection["db"];
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

const globalDb = globalThis as typeof globalThis & { woodSenseConnection?: Connection };

export function database() {
  return (globalDb.woodSenseConnection ??= createDatabase()).db;
}

export function transact<T>(db: Database, run: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(run);
}
