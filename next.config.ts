import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page here shows live, per-viewer data straight from SQLite, so the
  // classic fully-dynamic rendering model is the simpler fit.
  cacheComponents: false,
  output: "standalone",
  // build-image.bat builds into its own folder, so it works while start-tavli.bat is
  // running from .next (Windows locks the loaded SQLite driver).
  distDir: process.env.TAVLI_DIST_DIR || ".next",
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
