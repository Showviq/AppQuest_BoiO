import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets a check build run beside a dev server: NEXT_DIST_DIR=.next-check npm run build
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Renamed or removed sections (D-027): old links keep working.
  async redirects() {
    return [
      { source: "/journal", destination: "/magazine", permanent: true },
      { source: "/journal/:id", destination: "/magazine/:id", permanent: true },
      { source: "/moods", destination: "/discover", permanent: true },
      { source: "/quote", destination: "/highlights/card", permanent: true },
      { source: "/story/:id", destination: "/classics/:id", permanent: true },
    ];
  },
};

export default nextConfig;
