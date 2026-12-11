import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dev only: an HTTPS tunnel hostname (e.g. abc.ngrok-free.app). Meta Embedded Signup needs HTTPS.
  allowedDevOrigins: process.env.DEV_TUNNEL_HOST ? [process.env.DEV_TUNNEL_HOST] : [],
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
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
