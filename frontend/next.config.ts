import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

const nextConfig: NextConfig = {
  // Docker needs standalone output; Netlify's Next adapter builds from .next.
  output: process.env.NETLIFY ? undefined : "standalone",
  outputFileTracingRoot: fileURLToPath(new URL(".", import.meta.url)),
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
