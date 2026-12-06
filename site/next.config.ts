// rq:["../reqlan rq/site/site.rq".sync_presentations]
import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

import { ensurePresentationsRevision } from "./src/lib/presentations-watch";

ensurePresentationsRevision(fileURLToPath(new URL(".", import.meta.url)));

const basePath = process.env.SITE_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  trailingSlash: true,
  typedRoutes: true,
  distDir: "out",
  images: {
    unoptimized: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
};

export default nextConfig;
