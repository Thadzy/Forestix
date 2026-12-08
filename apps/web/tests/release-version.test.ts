import { execFileSync } from "node:child_process";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("node:child_process", () => ({ execFileSync: vi.fn() }));
const git = vi.mocked(execFileSync);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  git.mockReset();
});

it.each([
  { explicit: " abcdef0123 ", vercel: "0123456789", version: "abcdef0" },
  { explicit: " ", vercel: " fedcba9876 ", version: "fedcba9" },
])("uses the first nonempty build environment SHA ($version)", async ({ explicit, vercel, version }) => {
  vi.stubEnv("APP_RELEASE_SHA", explicit);
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", vercel);
  expect((await import("../next.config")).default.env?.WOODSENSE_VERSION).toBe(version);
  expect(git).not.toHaveBeenCalled();
});

it.each([
  { output: "722b436\n", version: "722b436" },
  { output: " ", version: "unavailable" },
  { output: null, version: "unavailable" },
])("falls back to Git or unavailable ($output)", async ({ output, version }) => {
  vi.stubEnv("APP_RELEASE_SHA", undefined);
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", undefined);
  git.mockImplementation(() => {
    if (output === null) throw new Error("Git repository unavailable");
    return output;
  });
  expect((await import("../next.config")).default.env?.WOODSENSE_VERSION).toBe(version);
  expect(git).toHaveBeenCalledWith("git", ["rev-parse", "--short", "HEAD"], expect.any(Object));
});
