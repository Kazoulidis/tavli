import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page here shows live, per-viewer data straight from SQLite, so the
  // classic fully-dynamic rendering model is the simpler fit.
  cacheComponents: false,
  output: "standalone",
  // build-image.bat builds into its own folder, so it works while start-tavli.bat is
  // running from .next (Windows locks the loaded SQLite driver).
  distDir: process.env.TAVLI_DIST_DIR || ".next",
  // The API for other programs may be used from any web page. A browser first asks (OPTIONS) whether it
  // may send the key; the key itself is what protects the API.
  headers: async () => [
    {
      source: "/api/v1/:path*",
      headers: [
        { key: "Access-Control-Allow-Origin", value: "*" },
        { key: "Access-Control-Allow-Headers", value: "Authorization, Content-Type" },
        { key: "Access-Control-Allow-Methods", value: "GET, POST, OPTIONS" },
        { key: "Access-Control-Max-Age", value: "86400" },
      ],
    },
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
