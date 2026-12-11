import { execFileSync } from "node:child_process";
import path from "node:path";
import type { NextConfig } from "next";
import { legacyPages } from "./src/shared/navigation";

function releaseVersion() {
  const sha = process.env.APP_RELEASE_SHA?.trim() || process.env.VERCEL_GIT_COMMIT_SHA?.trim();
  if (sha) return sha.slice(0, 7);

  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trim() || "unavailable";
  } catch {
    return "unavailable";
  }
}

const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tiles.openfreemap.org https://tiles.maps.eox.at",
  "font-src 'self'",
  "connect-src 'self' https://tiles.openfreemap.org https://tiles.maps.eox.at",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  serverExternalPackages: ["@electric-sql/pglite", "isomorphic-dompurify", "pg"],
  outputFileTracingRoot: path.join(process.cwd(), "../.."),
  outputFileTracingIncludes: { "/api/jobs/**": ["../../fixtures/forestix/predictions.json"], "/api/health": ["../../fixtures/forestix/predictions.json"] },
  experimental: { authInterrupts: true, cpus: 2 },
  env: { WOODSENSE_VERSION: releaseVersion() },
  async redirects() {
    return [
      { source: "/review/:id", destination: "/cases/:id", permanent: false },
      ...["balance", "alerts"].map((view) => ({
        source: "/quota", has: [{ type: "query" as const, key: "tab", value: view }],
        destination: "/purchasing?tab=quota&view=" + view, permanent: false,
      })),
      ...Object.entries(legacyPages).map(([source, destination]) => ({ source, destination, permanent: false })),
    ];
  },
  async headers() {
    return [{
      source: "/((?!api/(?:evidence|land-documents)/).*)",
      headers: [{ key: "Content-Security-Policy", value: csp }],
    }, {
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
};

export default config;
