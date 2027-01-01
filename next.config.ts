import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";

// Content Security Policy: what a page may load. External sources are only those the app uses:
// jsDelivr + projectnaptha for the on-device page scan (tesseract.js, D-027), Wikimedia for audio.
// 'unsafe-inline' scripts: the theme script in app/layout.tsx and Next's inline bootstrap (no nonces yet).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net${dev ? " 'unsafe-eval'" : ""}`,
  "worker-src 'self' blob: https://cdn.jsdelivr.net",
  "connect-src 'self' https://cdn.jsdelivr.net https://tessdata.projectnaptha.com",
  "img-src 'self' data: blob: https:",
  // The player of a review's YouTube video, loaded when the reader taps play (components/video).
  "frame-src https://www.youtube-nocookie.com",
  "media-src 'self' blob: https://upload.wikimedia.org",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
  ...(dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]),
];

const nextConfig: NextConfig = {
  // Next's memory copy of the page cache, in characters (Bangla takes two bytes each). The default, 50 MB, is too
  // much beside PostgreSQL on 1 GB; what is not in it comes from disk.
  cacheMaxMemorySize: 16 * 1024 * 1024,
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The characters' drawings: kept by the browser for a week, refreshed in the background after.
      { source: "/brand/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }] },
      { source: "/sacred/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }] },
      { source: "/characters/:file([a-z-]+\\.svg)", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }] },
    ];
  },
  // Lets a check build run beside a dev server: NEXT_DIST_DIR=.next-check npm run build
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Renamed or removed sections (D-027): old links keep working.
  async redirects() {
    return [
      { source: "/journal", destination: "/magazine", permanent: true },
      { source: "/journal/:id", destination: "/magazine/:id", permanent: true },
      { source: "/moods", destination: "/discover", permanent: true },
      { source: "/quote", destination: "/highlights/card", permanent: true },
      // Clubs became groups that read together (D-083).
      { source: "/clubs", destination: "/community?tab=groups", permanent: true },
      { source: "/clubs/:id", destination: "/community?tab=groups", permanent: true },
      { source: "/community", has: [{ type: "query", key: "tab", value: "clubs" }], destination: "/community?tab=groups", permanent: true },
      // Authors and publishers claim their page; staff work under /staff (D-086).
      { source: "/partner", destination: "/publishers", permanent: true },
      { source: "/story/:id", destination: "/classics/:id", permanent: true },
    ];
  },
};

export default nextConfig;
