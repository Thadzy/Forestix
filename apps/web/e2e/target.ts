const localURL = "http://127.0.0.1:3100";
const override = process.env.E2E_BASE_URL?.trim();
const target = new URL(override || localURL);

if (!/^https?:$/.test(target.protocol) || target.username || target.password || target.href !== target.origin + "/") {
  throw new Error("E2E_BASE_URL must be an HTTP(S) origin without credentials, a path, or a query");
}

export const baseURL = target.origin;
// Write tests require the server and isolated database owned by this run.
export const managedLocal = !override;
export const viewport = { width: 1440, height: 900 };
