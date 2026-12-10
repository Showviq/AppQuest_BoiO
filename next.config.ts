import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets a check build run beside a dev server: NEXT_DIST_DIR=.next-check npm run build
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Renamed or removed sections (D-027): old links keep working.
  async redirects() {
    return [
      { source: "/magazine", destination: "/journal", permanent: true },
      { source: "/magazine/:id", destination: "/journal/:id", permanent: true },
      { source: "/moods", destination: "/discover", permanent: true },
    ];
  },
};

export default nextConfig;
