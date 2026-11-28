import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets a check build run beside a dev server: NEXT_DIST_DIR=.next-check npm run build
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
