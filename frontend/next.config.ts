import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep deployment tracing within the frontend, even when a parent folder has a lockfile.
  outputFileTracingRoot: process.cwd(),
};

export default nextConfig;
