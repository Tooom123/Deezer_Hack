import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Les URL /api et /ws sont servies par le proxy unique (scripts/edge-proxy.mjs).
  // Ces réécritures dépannent si l'on ouvre directement :3000 (HTTP seulement).
  async rewrites() {
    const api = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:8000";
    return [{ source: "/api/:path*", destination: `${api}/api/:path*` }];
  },
  allowedDevOrigins: ["*.trycloudflare.com", "localhost", "127.0.0.1"],
  devIndicators: false,
};

export default nextConfig;
