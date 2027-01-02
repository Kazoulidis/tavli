import type { MetadataRoute } from "next";

/** Lets phones and computers add the website as an app, with its own icon and without the browser's bars. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Tavli Score",
    short_name: "Tavli",
    description: "Score tracking for Portes, Plakoto and Fevga.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f5f0e6",
    theme_color: "#f5f0e6",
    icons: [
      { src: "/app-192.png", sizes: "192x192", type: "image/png" },
      { src: "/app-512.png", sizes: "512x512", type: "image/png" },
      { src: "/app-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
