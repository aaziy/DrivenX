import { existsSync } from "node:fs";
import { resolve } from "node:path";

import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

/**
 * Load the monorepo-root .env.
 *
 * Next only looks for .env beside the app, but the database, storage and auth
 * configuration is shared with the worker, the seed script and the test suite — so it
 * lives at the root and is read from there. Duplicating it per app is how the two
 * copies drift and a deploy picks up the wrong bucket.
 */
for (const candidate of ["../../.env", ".env"]) {
  const path = resolve(process.cwd(), candidate);
  if (existsSync(path)) {
    process.loadEnvFile(path);
    break;
  }
}

/**
 * How large a server action's body may be.
 *
 * Next.js caps it at 1 MB unless told otherwise, and rejects anything bigger before our
 * own upload validation ever runs - so documents above 1 MB failed with a framework error
 * even though the form promised 10 MB. A phone photo of an Emirates ID is several
 * megabytes, so this is most real uploads, not an edge case.
 *
 * Derived from the same S3_MAX_UPLOAD_BYTES the form and the validator read, plus room
 * for the rest of the form's fields. Times six, because the Add customer form can carry an
 * Emirates ID, a passport and a licence at once, cards on both sides; each file is still
 * held to the single limit when it is checked. Three readings of one limit is how they drift.
 */
const FORM_OVERHEAD_BYTES = 2 * 1024 * 1024;
const configuredUpload = Number(process.env["S3_MAX_UPLOAD_BYTES"]);
const FILES_PER_FORM = 6;
const uploadLimitBytes =
  FILES_PER_FORM *
    (Number.isFinite(configuredUpload) && configuredUpload > 0 ? configuredUpload : 10 * 1024 * 1024) +
  FORM_OVERHEAD_BYTES;

const config: NextConfig = {
  reactStrictMode: true,

  // The floating dev badge renders in a portal that intercepts pointer events, which
  // makes every Playwright click in development flaky (P0-14).
  devIndicators: false,

  // Workspace packages ship TypeScript source rather than build output, so Next
  // compiles them itself. Keeps the monorepo free of a build step per package.
  transpilePackages: [
    "@drivenx/core",
    "@drivenx/db",
    "@drivenx/auth",
    "@drivenx/storage",
    "@drivenx/logger",
  ],

  // React-PDF loads its fonts and layout engine at run time; bundling it breaks both.
  serverExternalPackages: ["@prisma/client", "@node-rs/argon2", "@react-pdf/renderer"],

  experimental: {
    serverActions: { bodySizeLimit: uploadLimitBytes },
    // A second limit, on the copy of the body middleware is given. It defaults to 10 MB and
    // cuts the rest off rather than refusing it, so a form with several scans arrived broken.
    middlewareClientMaxBodySize: uploadLimitBytes,

    // Enables forbidden()/unauthorized() and the forbidden.tsx boundary, so a
    // permission failure renders 403 rather than being conflated with "not signed in".
    authInterrupts: true,
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

// Points next-intl at the per-request language resolver: the account's saved choice,
// then the device cookie.
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(config);
