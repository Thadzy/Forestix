export const localPort = Number(process.env.E2E_PORT?.trim() || "3100");
if (!Number.isInteger(localPort) || localPort < 1 || localPort > 65535) {
  throw new Error("E2E_PORT must be an integer from 1 to 65535");
}
const localURL = `http://127.0.0.1:${localPort}`;
export const freshDataDir = process.env.E2E_DATA_DIR?.trim();
if (freshDataDir && !/^\.data\/e2e-[a-z0-9-]+$/i.test(freshDataDir)) {
  throw new Error("E2E_DATA_DIR must name a fresh .data/e2e-* directory in this worktree");
}
export const localDataDir = freshDataDir ?? (localPort === 3100 ? ".data/e2e" : `.data/e2e-${localPort}`);
const override = process.env.E2E_BASE_URL?.trim();
const target = new URL(override || localURL);

if (!/^https?:$/.test(target.protocol) || target.username || target.password || target.href !== target.origin + "/") {
  throw new Error("E2E_BASE_URL must be an HTTP(S) origin without credentials, a path, or a query");
}

export const baseURL = target.origin;
// Write tests require the server and isolated database owned by this run.
export const managedLocal = !override;
export const viewport = { width: 1440, height: 900 };
