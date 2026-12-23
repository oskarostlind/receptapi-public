import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Transpile the workspace package (TS sources are consumed directly).
  transpilePackages: ["@receptapi/db"],
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/api/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET, OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "Content-Type, x-api-key" },
        ],
      },
    ];
  },
};

export default nextConfig;
