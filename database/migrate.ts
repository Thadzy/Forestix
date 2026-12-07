import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { migrate as migrateEmbedded } from "drizzle-orm/pglite/migrator";
import { migrate as migratePostgres } from "drizzle-orm/node-postgres/migrator";
import { createDatabase, repoRoot, type Connection } from "../apps/web/src/server/db/client";

export async function migrateDatabase(connection: Connection) {
  const config = { migrationsFolder: path.join(repoRoot, "database", "migrations") };
  if (connection.kind === "pglite") {
    await migrateEmbedded(connection.db, config);
  } else {
    await migratePostgres(connection.db, config);
  }
}

async function main() {
  loadEnvConfig(path.join(repoRoot, "apps", "web"), true);
  const connection = createDatabase();
  try {
    await migrateDatabase(connection);
    console.log(`Migrations applied (${connection.kind})`);
  } finally {
    await connection.close();
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === "migrate.ts") {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Migration failed");
    process.exitCode = 1;
  });
}
